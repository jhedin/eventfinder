#!/usr/bin/env node
// Stores curated flyer items into the database

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { createHash } from 'crypto';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

const CURATED_PATH = '/tmp/eventfinder-flyer-curated.json';
const RAW_PATH = '/tmp/eventfinder-flyer-batch-flipp.json';
const DB_PATH = 'data/eventfinder.db';

function hashItem(itemName, brand, salePrice, sourceId, saleEnd) {
  const str = `${itemName}|${brand || ''}|${salePrice}|${sourceId}|${saleEnd || ''}`;
  return createHash('sha256').update(str).digest('hex').slice(0, 32);
}

function normalizeStoreName(storeName) {
  return storeName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

function main() {
  const curated = JSON.parse(readFileSync(CURATED_PATH, 'utf8'));
  const raw = JSON.parse(readFileSync(RAW_PATH, 'utf8'));
  const db = new Database(DB_PATH);

  // Build a lookup from raw batch data: store_name -> { sale_start, sale_end, items: Map<name, item> }
  const rawByStore = new Map();
  for (const store of raw) {
    const itemMap = new Map();
    for (const item of store.items) {
      if (item.name) itemMap.set(item.name, item);
    }
    rawByStore.set(store.store_name, {
      sale_start: store.sale_start,
      sale_end: store.sale_end,
      items: itemMap,
    });
  }

  // Ensure sources exist for each store in curated data
  const insertSource = db.prepare(`
    INSERT OR IGNORE INTO sources (url, name, type, active)
    VALUES (?, ?, 'flyer', 1)
  `);
  const getSource = db.prepare(`SELECT id FROM sources WHERE url = ? AND type = 'flyer'`);

  const insertItem = db.prepare(`
    INSERT OR IGNORE INTO flyer_items
      (item_hash, item_name, brand, sale_price, regular_price, category,
       sale_start, sale_end, image_url, source_id, source_url)
    VALUES
      (@item_hash, @item_name, @brand, @sale_price, @regular_price, @category,
       @sale_start, @sale_end, @image_url, @source_id, @source_url)
  `);

  let stored = 0;
  let skipped = 0;

  // Collect all stores from curated data
  const allItems = Object.values(curated.categories).flat();
  const storeNames = [...new Set(allItems.map(i => i.store))];

  // Ensure source rows exist
  const sourceIdByStore = new Map();
  for (const storeName of storeNames) {
    const url = `flipp://${normalizeStoreName(storeName)}`;
    insertSource.run(url, storeName);
    const row = getSource.get(url);
    if (row) sourceIdByStore.set(storeName, row.id);
  }

  // Insert items
  const insertAll = db.transaction(() => {
    for (const [category, items] of Object.entries(curated.categories)) {
      for (const item of items) {
        const sourceId = sourceIdByStore.get(item.store);
        if (!sourceId) {
          console.warn(`  Warning: no source_id for store "${item.store}"`);
          skipped++;
          continue;
        }

        const rawStore = rawByStore.get(item.store);
        const rawItem = rawStore?.items.get(item.name);

        const saleStart = rawStore?.sale_start || null;
        const saleEnd = rawStore?.sale_end || null;
        const imageUrl = rawItem?.image_url || item.image_url || null;

        const itemHash = hashItem(item.name, item.brand, item.price, sourceId, saleEnd);
        const sourceUrl = `flipp://${normalizeStoreName(item.store)}`;

        const result = insertItem.run({
          item_hash: itemHash,
          item_name: item.name,
          brand: item.brand || null,
          sale_price: item.price,
          regular_price: item.original_price || null,
          category,
          sale_start: saleStart,
          sale_end: saleEnd,
          image_url: imageUrl,
          source_id: sourceId,
          source_url: sourceUrl,
        });

        if (result.changes > 0) stored++;
        else skipped++;
      }
    }
  });

  insertAll();
  db.close();

  console.log(`\nPhase 2.5 — Store:`);
  console.log(`  ${stored} items stored, ${skipped} duplicates skipped`);
}

main();
