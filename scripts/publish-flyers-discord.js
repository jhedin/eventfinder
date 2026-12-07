#!/usr/bin/env node
// Posts curated flyer deals to Discord

import { readFileSync } from 'fs';

const CURATED_PATH = '/tmp/eventfinder-flyer-curated.json';
const WEBHOOK_URL = process.env.DISCORD_FLYERS_WEBHOOK_URL;

const CATEGORY_EMOJI = {
  'Beverages': '🥤',
  'Pantry': '🥫',
  'Bakery': '🍞',
  'Frozen': '🧊',
  'Dairy': '🧀',
  'Produce': '🥬',
  'Meat & Seafood': '🥩',
};

const CATEGORY_COLOR = {
  'Beverages': 3447003,       // blue
  'Pantry': 10181046,         // purple
  'Bakery': 15844367,         // orange
  'Frozen': 3426654,          // teal
  'Dairy': 16777215,          // white-ish → use light blue
  'Produce': 5763719,         // green
  'Meat & Seafood': 15158332, // red
};

const POSTING_ORDER = [
  'Beverages',
  'Pantry',
  'Bakery',
  'Frozen',
  'Dairy',
  'Produce',
  'Meat & Seafood',
];

function formatItem(item) {
  const price = item.price || '?';
  const orig = item.original_price ? ` ~~${item.original_price}~~` : '';
  const disc = item.discount ? ` (-${item.discount}%)` : '';
  const store = ` @ ${item.store}`;
  const name = item.name.length > 70 ? item.name.slice(0, 67) + '...' : item.name;
  return `• ${name} — **${price}**${orig}${disc}${store}`;
}

function chunkDescription(lines, maxChars = 3900) {
  const chunks = [];
  let current = [];
  let len = 0;
  for (const line of lines) {
    if (len + line.length + 1 > maxChars && current.length > 0) {
      chunks.push(current.join('\n'));
      current = [];
      len = 0;
    }
    current.push(line);
    len += line.length + 1;
  }
  if (current.length > 0) chunks.push(current.join('\n'));
  return chunks;
}

async function postMessage(payload) {
  const resp = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Discord API error ${resp.status}: ${text}`);
  }
  // Rate limit: Discord allows ~5 messages per 2s per webhook
  await new Promise(r => setTimeout(r, 500));
}

async function main() {
  if (!WEBHOOK_URL) {
    console.warn('Warning: DISCORD_FLYERS_WEBHOOK_URL not set — skipping Discord post');
    return;
  }

  const curated = JSON.parse(readFileSync(CURATED_PATH, 'utf8'));
  const categories = curated.categories;

  // Count totals
  const totalItems = Object.values(categories).reduce((n, items) => n + items.length, 0);
  const storeSet = new Set(Object.values(categories).flat().map(i => i.store));

  // 1. Header message (posted first → appears at top)
  await postMessage({
    content: `🛒 **Flyer Deals** — ${totalItems} deals from ${storeSet.size} stores · ${curated.date}`,
  });
  console.log('Posted header message');

  // 2. Category embeds in posting order (low priority first)
  for (const cat of POSTING_ORDER) {
    const items = categories[cat];
    if (!items || items.length === 0) continue;

    const emoji = CATEGORY_EMOJI[cat] || '📦';
    const color = CATEGORY_COLOR[cat] || 7506394;
    const lines = items.map(formatItem);
    const chunks = chunkDescription(lines);

    for (let i = 0; i < chunks.length; i++) {
      const title = chunks.length > 1 ? `${emoji} ${cat} (${i + 1}/${chunks.length})` : `${emoji} ${cat}`;
      await postMessage({
        embeds: [{
          title,
          color,
          description: chunks[i],
        }],
      });
    }
    console.log(`Posted ${cat} (${items.length} items)`);
  }

  // 3. Highlights embed (posted last → appears at bottom, seen first)
  // Find genuine staple matches for highlights
  const REAL_STAPLES = [
    { label: 'Chicken Thighs', key: 'Chicken Thighs' },
    { label: 'Classico Sauce', key: 'Classico Sauce' },
    { label: 'Peppers', key: 'Peppers' },
    { label: "Siggi's Yogurt", key: "Siggi's Yogurt" },
    { label: 'Gorgonzola', key: 'Gorgonzola' },
    { label: "Balderson's Cheddar", key: "Balderson's Cheddar" },
    { label: 'Swiss Delice', key: 'Swiss Delice' },
    { label: 'Que Pasa Chips', key: 'Que Pasa Chips' },
    { label: 'No Name Flour', key: 'No Name Flour' },
  ];
  const GENERIC_STAPLES = new Set(['Butter', 'Milk', 'Eggs']);

  const highlights = [];

  // First: specific named staples
  const allItems = Object.values(categories).flat();
  for (const s of REAL_STAPLES) {
    const matches = allItems.filter(i => i.staple === s.key);
    if (matches.length > 0) highlights.push(matches[0]);
  }

  // Then: generic staples with discount
  for (const label of GENERIC_STAPLES) {
    const matches = allItems
      .filter(i => i.staple === label && i.discount)
      .sort((a, b) => (b.discount || 0) - (a.discount || 0));
    if (matches.length > 0 && highlights.length < 10) highlights.push(matches[0]);
  }

  // Then: best discounts overall (not already in highlights)
  const highlighted = new Set(highlights.map(i => i.name));
  const topDeals = allItems
    .filter(i => i.discount && !highlighted.has(i.name))
    .sort((a, b) => (b.discount || 0) - (a.discount || 0))
    .slice(0, 10 - highlights.length);
  highlights.push(...topDeals);

  if (highlights.length > 0) {
    const lines = highlights.slice(0, 10).map(item => {
      const price = item.price || '?';
      const orig = item.original_price ? ` ~~${item.original_price}~~` : '';
      const disc = item.discount ? ` (${item.discount}% off)` : '';
      const store = ` @ ${item.store}`;
      const name = item.name.length > 65 ? item.name.slice(0, 62) + '...' : item.name;
      return `• ${name} — **${price}**${orig}${disc}${store}`;
    });

    await postMessage({
      embeds: [{
        title: '⭐ Highlights — This Week\'s Best Deals',
        color: 16766720,
        description: lines.join('\n'),
      }],
    });
    console.log(`Posted highlights (${highlights.length} items)`);
  }

  console.log('✅ Discord post complete');
}

main().catch(err => {
  console.error('Discord publish error:', err);
  process.exit(1);
});
