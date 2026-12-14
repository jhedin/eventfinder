#!/usr/bin/env node

import fs from 'fs';

const CURATED_PATH = '/tmp/eventfinder-flyer-curated.json';

// Read env from .env file (agent never sees credentials — only uses them)
function loadEnv() {
  try {
    const envPath = new URL('../.env', import.meta.url).pathname;
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // .env not present — rely on process.env already set
  }
}
loadEnv();

const WEBHOOK_URL = process.env.DISCORD_FLYERS_WEBHOOK_URL;

if (!WEBHOOK_URL) {
  console.warn('Warning: DISCORD_FLYERS_WEBHOOK_URL is not set. Skipping Discord post.');
  process.exit(0);
}

const curated = JSON.parse(fs.readFileSync(CURATED_PATH, 'utf8'));

async function postToDiscord(payload) {
  const res = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Discord webhook failed: ${res.status} ${text}`);
  }
  // Respect rate limit
  await new Promise(r => setTimeout(r, 500));
}

function formatItem(item) {
  let line = `• ${item.name}`;
  if (item.brand) line += ` (${item.brand})`;
  line += ` — **${item.price}**`;
  if (item.original_price) line += ` ~~${item.original_price}~~`;
  line += ` @ ${item.store}`;
  if (item.alternatives && item.alternatives.length > 0) {
    const alts = item.alternatives.slice(0, 2).map(a => `${a.price} @ ${a.store}`).join(', ');
    line += ` (also ${alts})`;
  }
  return line;
}

function formatHighlightItem(item) {
  let line = `• ${item.name}`;
  if (item.brand) line += ` (${item.brand})`;
  line += ` — **${item.price}**`;
  if (item.original_price) {
    line += ` ~~${item.original_price}~~`;
    if (item.discount_pct > 0) line += ` (${item.discount_pct}% off)`;
  }
  line += ` @ ${item.store}`;
  return line;
}

const CATEGORY_ICONS = {
  'Meat & Seafood': '🥩',
  'Produce': '🥬',
  'Dairy': '🧀',
  'Bakery': '🍞',
  'Frozen': '🧊',
  'Pantry': '🥫',
  'Beverages': '🥤',
};

const CATEGORY_COLORS = {
  'Meat & Seafood': 15158332,  // red
  'Produce': 3066993,          // green
  'Dairy': 16776960,           // yellow
  'Bakery': 15105570,          // orange
  'Frozen': 3447003,           // blue
  'Pantry': 10181046,          // purple
  'Beverages': 1752220,        // teal
};

// Count totals
const totalItems = Object.values(curated.categories).reduce((a, c) => a + c.length, 0);
const totalStores = new Set(
  Object.values(curated.categories).flat().map(i => i.store)
).size;

// Post order: header, low-priority, mid, high, highlights
const POST_ORDER = ['Beverages', 'Pantry', 'Bakery', 'Frozen', 'Dairy', 'Produce', 'Meat & Seafood'];

// 1. Header message
await postToDiscord({
  content: `🛒 **Flyer Deals** — ${totalItems} deals from ${totalStores} stores · ${curated.date}`,
});
console.log('Posted header');

// 2. Category embeds (in post order)
for (const cat of POST_ORDER) {
  const items = curated.categories[cat];
  if (!items || items.length === 0) continue;

  const icon = CATEGORY_ICONS[cat] || '🏪';
  const color = CATEGORY_COLORS[cat] || 0x95a5a6;
  const lines = items.map(formatItem);

  // Split into chunks of max 4096 chars
  const chunks = [];
  let current = '';
  for (const line of lines) {
    if ((current + '\n' + line).length > 4000) {
      if (current) chunks.push(current);
      current = line;
    } else {
      current = current ? current + '\n' + line : line;
    }
  }
  if (current) chunks.push(current);

  for (let i = 0; i < chunks.length; i++) {
    const title = chunks.length > 1 ? `${icon} ${cat} (${i + 1}/${chunks.length})` : `${icon} ${cat}`;
    await postToDiscord({
      embeds: [{ title, color, description: chunks[i] }],
    });
  }
  console.log(`Posted ${cat}`);
}

// 3. Highlights embed — staples + highest discount items
const allItems = Object.values(curated.categories).flat();
const highlights = allItems
  .filter(i => i.is_staple || i.discount_pct >= 25)
  .sort((a, b) => {
    if (a.is_staple && !b.is_staple) return -1;
    if (!a.is_staple && b.is_staple) return 1;
    return b.discount_pct - a.discount_pct;
  })
  .slice(0, 10);

if (highlights.length > 0) {
  const description = highlights.map(formatHighlightItem).join('\n');
  await postToDiscord({
    embeds: [{
      title: '⭐ Highlights — This Week\'s Best Deals',
      color: 16766720,
      description,
    }],
  });
  console.log('Posted highlights');
}

console.log('✅ Discord posting complete');
