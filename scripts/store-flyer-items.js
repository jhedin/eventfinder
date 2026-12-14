#!/usr/bin/env node

import fs from 'fs';
import { createHash } from 'crypto';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CURATED_PATH = '/tmp/eventfinder-flyer-curated.json';
const DB_PATH = path.join(__dirname, '..', 'data', 'eventfinder.db');

const curated = JSON.parse(fs.readFileSync(CURATED_PATH, 'utf8'));
const db = new Database(DB_PATH);

function itemHash(itemName, brand, salePrice, sourceId, saleEnd) {
  return createHash('sha256')
    .update(`${itemName}|${brand || ''}|${salePrice}|${sourceId}|${saleEnd || ''}`)
    .digest('hex');
}

// Ensure sources exist for each store
const ensureSource = db.prepare(`
  INSERT OR IGNORE INTO sources (url, name, type, active)
  VALUES (?, ?, 'flyer', 1)
`);
const getSourceId = db.prepare(`SELECT id FROM sources WHERE url = ?`);

// Insert flyer item
const insertItem = db.prepare(`
  INSERT OR IGNORE INTO flyer_items
    (item_hash, item_name, brand, sale_price, regular_price, category,
     sale_start, sale_end, image_url, source_id, source_url)
  VALUES
    (@item_hash, @item_name, @brand, @sale_price, @regular_price, @category,
     @sale_start, @sale_end, @image_url, @source_id, @source_url)
`);

let totalStored = 0;
let totalDuplicates = 0;

const storeTransaction = db.transaction((items) => {
  let stored = 0, dupes = 0;
  for (const item of items) {
    // Ensure source
    const sourceUrl = `flipp://${item.store.toLowerCase().replace(/\s+/g, '-')}`;
    ensureSource.run(sourceUrl, item.store);
    const row = getSourceId.get(sourceUrl);
    const sourceId = row.id;

    const hash = itemHash(item.name, item.brand, item.price, sourceId, item.sale_end);

    const result = insertItem.run({
      item_hash: hash,
      item_name: item.name,
      brand: item.brand || null,
      sale_price: item.price,
      regular_price: item.original_price || null,
      category: item.category,
      sale_start: item.sale_start ? item.sale_start.slice(0, 10) : null,
      sale_end: item.sale_end ? item.sale_end.slice(0, 10) : null,
      image_url: item.image_url || null,
      source_id: sourceId,
      source_url: sourceUrl,
    });

    if (result.changes > 0) stored++;
    else dupes++;
  }
  return { stored, dupes };
});

// Collect all items
const allItems = [];
for (const [cat, items] of Object.entries(curated.categories)) {
  for (const item of items) {
    allItems.push({ ...item, category: cat });
  }
}

const { stored, dupes } = storeTransaction(allItems);
totalStored += stored;
totalDuplicates += dupes;

console.log(`Phase 2.5 — Store: ${totalStored} items stored, ${totalDuplicates} duplicates skipped`);

db.close();
