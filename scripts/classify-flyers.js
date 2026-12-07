#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'fs';

const RAW_PATH = '/tmp/eventfinder-flyer-batch-flipp.json';
const OUT_PATH = '/tmp/eventfinder-flyer-curated.json';

const SKIP_STORES = new Set([
  'Canadian Tire',
  'London Drugs',
  'Co-op Wine Spirits Beer',
  'Sobeys & Safeway Liquor',
  'Shoppers Drug Mart',
  'Sobeys', // duplicate of Safeway
]);

// Keywords that indicate non-food / items to skip
const SKIP_PATTERNS = [
  /\b(battery|batteries|charger|cable|usb|hdmi|remote|bulb|light|lamp|vacuum|blender|toaster|coffee maker|air fryer|kettle|appliance|electronics|gadget)\b/i,
  /\b(shampoo|conditioner|razor|shave|toothbrush|toothpaste|deodorant|perfume|cologne|fragrance|lotion|moisturizer|sunscreen|cosmetic|makeup|mascara|lipstick|nail polish|skincare|beauty product|bath product)\b/i,
  /\b(diaper|baby food|formula|wipe|pacifier|stroller|car seat)\b/i,
  /\b(cat food|dog food|pet food|kibble|litter|treat for (cats|dogs))\b/i,
  /\b(laundry|detergent|fabric softener|dryer sheet|dishwasher pod|dish soap|cleaner|bleach|mop|broom|sponge|garbage bag|trash bag|zip-lock|ziploc)\b/i,
  /\b(vitamin|supplement|probiotic|omega|zinc|magnesium|melatonin|advil|tylenol|ibuprofen|medication|pharmacy|drug)\b/i,
  /\b(toilet paper|paper towel|tissue|facial tissue)\b/i,
  /\b(slipper|shoe|clothing|apparel|jacket|sweater|hoodie|sock|underwear|gift set)\b/i,
  /\b(toy|game|puzzle|book|dvd|cd|plant|flower|wrapping|decoration|ornament|christmas tree)\b/i,
  /\b(whisky|whiskey|vodka|rum|gin|tequila|brandy|cognac|liqueur|spirits|beer|lager|ale|cider|wine|champagne|prosecco|mead|cooler)\b/i,
  /\b(dinnerware|serveware|drinkware|waterbottle|water bottle|tea towel|kitchen towel|dish towel|cookware|bakeware|cutting board|utensil|flatware|silverware)\b/i,
  /bath (product|set|gift)|beauty (product|set|gift)|\bspa\b/i,
  /\b(foil|parchment paper|cling wrap|plastic wrap|wax paper|butcher paper)\b/i,
  /\bplush\b|\bstuffed animal\b|\bteddy bear\b/i,
  /gift set|holiday set|beauty set/i,
  /\b(covergirl|maybelline|revlon|loreal|l'oreal|noxzema|olay|dove|axe|dove|pantene|herbal essence|old spice)\b/i,
  /\bmilk.?bone\b|\bdog treat\b|\bcat treat\b|\bpet treat\b/i,
  /peanut butter(?! cup).*cluster|cluster.*peanut butter/i,
];

// Staples from preferences (lowercase for matching)
const STAPLES = [
  { pattern: /chicken thigh/i, label: 'Chicken Thighs' },
  { pattern: /classico/i, label: 'Classico Sauce' },
  { pattern: /scotch bonnet|bell pepper|jalapen|habanero|chili pepper/i, label: 'Peppers' },
  { pattern: /\bmilk\b/i, label: 'Milk' },
  { pattern: /\beggs?\b/i, label: 'Eggs' },
  { pattern: /\bbutter\b/i, label: 'Butter' },
  { pattern: /siggi/i, label: "Siggi's Yogurt" },
  { pattern: /gorgonzola/i, label: 'Gorgonzola' },
  { pattern: /balderson/i, label: "Balderson's Cheddar" },
  { pattern: /swiss delice/i, label: 'Swiss Delice' },
  { pattern: /que pasa/i, label: 'Que Pasa Chips' },
  { pattern: /no name.*flour|flour.*no name/i, label: 'No Name Flour' },
];

// Category classification
function categorize(name, brand = '') {
  const text = `${name} ${brand || ''}`.toLowerCase();

  if (/chicken|beef|pork|lamb|turkey|salmon|shrimp|prawn|\bfish\b|seafood|steak|roast|\bham\b|sausage|bacon|pepperoni|deli meat|\bmeat\b|\bloin\b|brisket|ribeye|sirloin|\bcod\b|\btuna\b|tilapia|crab|lobster|\bclam\b(?!shell)|oyster|scallop|mussel|halibut|trout|snapper|\bmahi\b|\bperch\b|catfish|haddock|anchovy|sardine|smoked salmon|\blox\b/.test(text)) {
    return 'Meat & Seafood';
  }
  // Bakery first so "Banana Cake", "Butter Croissants" → Bakery, not Produce/Dairy
  if (/\bbreads?\b|\bbagels?\b|\bbuns?\b|\bmuffins?\b|\bcroissants?\b|\bcakes?\b(?! mix)|\bcookies?\b|\bpastry\b|\bpastries\b|\bdonuts?\b|\bdoughnuts?\b|\bbaguettes?\b|\bloafs?\b|\bloaves\b|\bpita\b|\btortillas?\b|\brolls?\b(?! on)|\bpretzels?\b|\bbrioche\b|\bfocaccia\b|\bnaan\b|\bchapati\b|\brye\b|\bsourdough\b|\bcake mix\b|\bphyllo\b|\bmochi\b/.test(text)) {
    return 'Bakery';
  }
  // Produce before Dairy so "Butter Gold Potatoes" goes to Produce, not Dairy
  if (/\bapple\b(?! juice)|\borange\b(?! juice)|\bbanana\b|\blemon\b|\blime\b|\bberr(y|ies)\b|\bgrape(s)?\b|\bmango\b|\bpineapple\b|\bavocado\b|\btomato\b|\blettuce\b|\bspinach\b|\bkale\b|\bbroccoli\b|\bcarrot\b|\bcucumber\b|\bpepper\b(?! oni)|\bonion\b|\bgarlic\b|\bpotat(o|oes)\b|\bmushroom\b|\bzucchini\b|\bcelery\b|\basparagus\b|\bvegetable\b|\bfruit\b(?! cake)|\bsalad\b|\bcabbage\b|\bcorn\b(?! (chip|starch|dog))|\bbeans?\b|\bpeas?\b|\bsquash\b|\byam\b|\bfennel\b|\bartichoke\b|\bleek\b|\bradish\b|\bbeet\b|\bturnip\b|\bparsnip\b|\barugula\b|\beggplant\b|\bchili\b|\bjalapeno?\b|\bhabanero\b|scotch bonnet/.test(text)) {
    return 'Produce';
  }
  if (/\bmilk\b(?! chocolate| tea)|\bcheese\b|(?<!peanut |almond )\bbutter\b(?! (tart|gold))|\byogurt\b|\bcream\b(?! puff)|\beggs?\b(?! noodle| roll|\s*fried)|\bmargarine\b|sour cream|whipped cream|\bbrie\b|\bcheddar\b|\bmozzarella\b|\bparmesan\b|\bfeta\b|\bgouda\b|cream cheese|ice cream|\bgelato\b|\bsorbet\b|\bdairy\b|\bkefir\b|cottage cheese/.test(text)) {
    return 'Dairy';
  }
  // Beverages - check after bakery to avoid "water cracker" going to beverages
  if (/\bjuice\b|\bwater\b(?! cracker)|\bsoda\b|\bpop\b(?! corn)|\bdrink\b|\bbeverage\b|\bcoffee\b(?! cake)|\btea\b(?! towel)|\bkombucha\b|\bsmoothie\b|\blemonade\b|\bsparkling\b|\benergy drink\b/.test(text)) {
    return 'Beverages';
  }
  if (/\bfrozen\b|\bpizza\b|\bfries\b|\bnugget\b|\bwaffle\b|\bpancake\b|\bburrito\b|\blasagna\b|\bpot pie\b|\bedamame\b/.test(text)) {
    return 'Frozen';
  }
  if (/\bpasta\b|\brice\b|\bsauce\b|\boil\b|\bvinegar\b|\bflour\b|\bsugar\b|\bsalt\b|\bspice\b|\bseasoning\b|\bcanned\b|\bsoup\b|\bbroth\b|\bstock\b|\bcereal\b|\boatmeal\b|\bgranola\b|\bchip\b|\bcracker\b|\bnut\b|\bdried\b|\bketchup\b|\bmustard\b|\bmayo\b|\bmayonnaise\b|\bcondiment\b|\bjam\b|\bhoney\b|\bsyrup\b|peanut butter|almond butter|\btahini\b|\bhummus\b|\bsalsa\b|\bguacamole\b|\bdressing\b|\bmarinade\b|coconut milk|\blentil\b|\bchickpea\b|\bquinoa\b|\bcouscous\b|\bbarley\b|\bpopcorn\b|trail mix/.test(text)) {
    return 'Pantry';
  }
  return null; // unknown — skip
}

function isSkipped(name, brand = '') {
  const text = `${name} ${brand || ''}`;
  return SKIP_PATTERNS.some(re => re.test(text));
}

function isStaple(name, brand = '') {
  const text = `${name} ${brand || ''}`;
  for (const s of STAPLES) {
    if (s.pattern.test(text)) return s.label;
  }
  return null;
}

function formatPrice(item) {
  if (!item.price) return null;
  const p = parseFloat(item.price);
  const unit = item.price_unit ? `/${item.price_unit}` : '';
  return `$${p.toFixed(2)}${unit}`;
}

function main() {
  const raw = JSON.parse(readFileSync(RAW_PATH, 'utf8'));

  const stats = {};
  const categories = {
    'Meat & Seafood': [],
    'Produce': [],
    'Dairy': [],
    'Bakery': [],
    'Frozen': [],
    'Pantry': [],
    'Beverages': [],
  };

  // Track items seen to deduplicate across stores
  const seenItems = new Map(); // normalized name -> best entry

  for (const store of raw) {
    const storeName = store.store_name;
    if (SKIP_STORES.has(storeName)) {
      stats[storeName] = { kept: 0, dropped: store.items.length, reason: 'store skipped' };
      continue;
    }

    let kept = 0, dropped = 0;

    for (const item of store.items) {
      if (!item.name || !item.price) { dropped++; continue; }

      const name = item.name.trim();
      const brand = item.brand ? item.brand.trim() : '';

      if (isSkipped(name, brand)) { dropped++; continue; }

      const cat = categorize(name, brand);
      if (!cat) { dropped++; continue; }

      const stapleLabel = isStaple(name, brand);
      const discount = item.discount || 0;
      const priceFormatted = formatPrice(item);

      const entry = {
        name,
        brand: brand || undefined,
        price: priceFormatted,
        original_price: item.original_price ? `$${parseFloat(item.original_price).toFixed(2)}` : undefined,
        discount: discount || undefined,
        store: storeName,
        staple: stapleLabel || undefined,
        category: cat,
        image_url: item.image_url || undefined,
        _raw_price: parseFloat(item.price),
      };

      // Deduplication: normalize key = lowercase name
      const key = `${cat}::${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const existing = seenItems.get(key);
      if (existing) {
        // Keep the cheaper/better deal
        if (entry._raw_price < existing._raw_price) {
          entry._also = `also $${existing._raw_price.toFixed(2)} @ ${existing.store}`;
          seenItems.set(key, entry);
          existing._replaced = true;
        } else {
          entry._also_note = `also $${entry._raw_price.toFixed(2)} @ ${storeName}`;
          existing._also = entry._also_note;
          dropped++;
          continue;
        }
      } else {
        seenItems.set(key, entry);
      }

      categories[cat].push(entry);
      kept++;
    }

    stats[storeName] = { kept, dropped };
  }

  // Sort each category: staples first, then by discount %, then by name
  for (const cat of Object.keys(categories)) {
    categories[cat] = categories[cat]
      .filter(i => !i._replaced)
      .sort((a, b) => {
        const aStaple = a.staple ? 1 : 0;
        const bStaple = b.staple ? 1 : 0;
        if (aStaple !== bStaple) return bStaple - aStaple;
        const aDisc = a.discount || 0;
        const bDisc = b.discount || 0;
        if (aDisc !== bDisc) return bDisc - aDisc;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 20); // cap at 20 per category
  }

  // Clean up internal fields
  for (const items of Object.values(categories)) {
    for (const item of items) {
      delete item._raw_price;
      delete item._replaced;
      delete item._also_note;
    }
  }

  const result = {
    date: new Date().toISOString().slice(0, 10),
    categories,
  };

  writeFileSync(OUT_PATH, JSON.stringify(result, null, 2));

  // Print summary
  console.log('\n=== Classification Summary ===\n');
  for (const [store, s] of Object.entries(stats)) {
    const reason = s.reason ? ` (${s.reason})` : '';
    console.log(`  ${store}: ${s.kept} kept, ${s.dropped} dropped${reason}`);
  }

  console.log('\nCategory totals:');
  let total = 0;
  for (const [cat, items] of Object.entries(categories)) {
    console.log(`  ${cat}: ${items.length}`);
    total += items.length;
  }
  console.log(`  TOTAL: ${total} items kept\n`);
  console.log(`Written to ${OUT_PATH}`);
}

main();
