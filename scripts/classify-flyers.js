#!/usr/bin/env node

import fs from 'fs';

const RAW_INPUT = '/tmp/eventfinder-flyer-batch-flipp.json';
const CURATED_OUTPUT = '/tmp/eventfinder-flyer-curated.json';

const batch = JSON.parse(fs.readFileSync(RAW_INPUT, 'utf8'));

// Stores to skip entirely (non-food / alcohol)
const SKIP_STORES = new Set([
  'Canadian Tire',
  'Co-op Wine Spirits Beer',
  'Sobeys & Safeway Liquor',
]);

// Sobeys → deduplicate in favour of Safeway
const SOBEYS_ALIAS = 'Sobeys';
const SAFEWAY_NAME = 'Safeway';

// Keywords that mark an item as non-food (drop these)
const NON_FOOD_PATTERNS = [
  /pharmacy|pharmacist/i,
  /shampoo|conditioner|hair\s+(dye|colour|color|gel|spray|mask)|hair\s+care/i,
  /toothpaste|toothbrush|mouthwash|dental\s+floss|oral\s+b|colgate|crest/i,
  /deodorant|antiperspirant|body\s+wash|body\s+lotion|soap\s+(bar|liquid)|hand\s+soap/i,
  /mascara|foundation|lipstick|blush|eyeshadow|concealer|makeup|cosmetic/i,
  /sunscreen|spf|skincare|moisturizer|face\s+(wash|cream|mask|lotion)/i,
  /diaper|baby\s+(formula|food|wipes|lotion|shampoo)|pampers|huggies|puree\b/i,
  /pet\s+(food|treat|toy|litter)|dog\s+(food|treat)|cat\s+(food|treat|litter)|purina|pedigree|whiskas/i,
  /laundry\s+(detergent|pod|sheet)|tide\s+pod|dryer\s+sheet|fabric\s+softener/i,
  /dish\s+(soap|detergent|pod)|cascade\s+pod/i,
  /toilet\s+paper|paper\s+towel|kleenex|tissue/i,
  /vitamin\s+[a-z]+|supplement|probiotic\s+capsule|omega[\s-]?3\s+capsule|fish\s+oil\s+capsule/i,
  /advil|tylenol|ibuprofen|acetaminophen|medication|cold\s+(remedy|medicine)/i,
  /razor|shave|gillette|schick/i,
  /garbage\s+(bag|bin)|trash\s+bag|recycling\s+bag/i,
  /candle|air\s+freshener|febreze|wax\s+melt/i,
  /notebook|pen\b|pencil|school\s+supply/i,
  /greeting\s+card|gift\s+(wrap|bag|box)/i,
  /battery|batteries|flashlight|light\s+bulb/i,
  /cleaning\s+(wipe|spray|product)|bleach|disinfectant|lysol|windex/i,
  /alcohol|beer\s+\d|wine\s+\d|cider\s+\d|\bspirits?\b|\bwhisk(e?y)\b|\bvodka\b|\brum\b|\bgin\b|\btequila\b/i,
  /tobacco|cigarette|vape|e-cigarette/i,
  /motor\s+oil|tire|automotive/i,
  /paint\b|hardware|tool\b|drill\b|saw\b/i,
  /toy\b|lego|game\s+controller|gaming|console/i,
  /clothing|apparel|shirt|pants|jacket|shoes|boots/i,
  /kitchenware|cookware|pot\s+set|pan\s+set|blender|toaster|appliance/i,
  /television|tv\b|laptop|tablet|phone|headphone|speaker\b/i,
];

// Keywords that positively identify food categories
const CATEGORIES = {
  'Meat & Seafood': [
    /chicken\s*(breast|thigh|leg|wing|drum|strip|tender|cutlet|whole|roast|boneless|skinless)/i,
    /ground\s+(beef|turkey|chicken|pork|lamb)/i,
    /beef\s*(steak|roast|brisket|ribs|tenderloin|sirloin|blade|chuck|flank|short\s*rib)/i,
    /steak/i,
    /pork\s*(chop|loin|tenderloin|ribs|belly|shoulder|roast|back)/i,
    /bacon/i,
    /sausage|bratwurst|chorizo|salami|pepperoni/i,
    /salmon|halibut|cod|tilapia|tuna\s*(steak|fillet)|shrimp|prawn|scallop|crab|lobster|oyster|mussel|clam/i,
    /deli\s*(meat|slice|ham|turkey|chicken)/i,
    /turkey\s*(whole|breast|thigh)/i,
    /lamb\s*(chop|leg|rack|shoulder)/i,
    /hot\s*dog|wiener/i,
    /\bham\b/i,
    /seafood/i,
    /fish\s+(fillet|steak|cake)/i,
  ],
  'Produce': [
    /apple|orange|banana|grape|strawberr|blueberr|raspberr|blackberr|mango|pineapple|melon|watermelon|cantaloupe|peach|pear|plum|cherry|kiwi|avocado|lemon|lime|grapefruit|tangerine|clementine/i,
    /tomato|potato|onion|garlic|pepper|bell\s*pepper|hot\s*pepper|jalapen|habanero|scotch\s*bonnet|carrot|broccoli|cauliflower|lettuce|spinach|kale|celery|cucumber|zucchini|squash|eggplant|corn|mushroom|asparagus|green\s*bean|snap\s*pea|sweet\s*potato|yam|beet|turnip|radish|cabbage|bok\s*choy|pak\s*choi|ginger|parsnip|leek|fennel/i,
    /fresh\s+(herb|basil|cilantro|parsley|mint|dill|rosemary|thyme)/i,
    /salad\s+kit|pre-?washed\s+salad|spring\s+mix/i,
    /green\s+onion|scallion|shallot/i,
    /produce\b/i,
    /vegetable|fruit\s+bag|fruit\s+basket/i,
  ],
  'Dairy': [
    /milk\s*(\d|%|litre|L\b)/i,
    /\bmilk\b/i,
    /egg|dozen/i,
    /butter\b/i,
    /cheese\s*(slice|block|shred|ball|wedge|stick|crumble)/i,
    /\bcheese\b/i,
    /cheddar|mozzarella|parmesan|gouda|swiss|brie|camembert|feta|gorgonzola|stilton|havarti|emmental|gruy[eè]re|pepper\s*jack|monterey\s*jack/i,
    /yogurt|yoghurt|siggi/i,
    /cream\s+(cheese|cheese\s+spread|fraiche)/i,
    /sour\s+cream/i,
    /whipping\s+cream|heavy\s+cream/i,
    /ice\s+cream|gelato|sorbet/i,
    /coffee\s+cream|half\s+and\s+half/i,
    /balderson/i,
    /lactantia|gay\s*lea|natrel/i,
  ],
  'Bakery': [
    /bread\s*(loaf|slice|white|whole\s*wheat|rye|sourdough|multigrain)?/i,
    /bun|roll|brioche|bagel|english\s+muffin|pita|naan|tortilla|wrap/i,
    /croissant|pastry|danish|donut|muffin|scone/i,
    /cake|cupcake|pie\s*(crust|shell)?/i,
    /cookie\b|biscuit\b/i,
    /cracker/i,
    /artisan\s+bread/i,
    /gluten.free\s+(bread|bun|wrap)/i,
  ],
  'Frozen': [
    /frozen\s+(meal|pizza|entree|dinner|lasagna|appetizer|snack)/i,
    /frozen\s+(vegetable|fruit|berry|edamame|corn|pea|broccoli)/i,
    /frozen\s+(fish|shrimp|chicken|beef|meat)/i,
    /pizza\s*(frozen|take\s+and\s+bake)/i,
    /tater\s+tot|hash\s+brown\s+frozen|frozen\s+fries|french\s+fries\s+frozen/i,
    /ice\s+cream|frozen\s+yogurt|popsicle|novelty\s+bar/i,
    /edamame/i,
  ],
  'Pantry': [
    /classico|pasta\s+sauce|marinara|tomato\s+sauce|tomato\s+paste/i,
    /olive\s+oil|vegetable\s+oil|canola\s+oil|coconut\s+oil|avocado\s+oil/i,
    /pasta\s*(penne|spaghetti|linguine|fettuccine|rotini|farfalle|rigatoni|macaroni)|macaroni|noodle/i,
    /\brice\b|basmati|jasmine\s+rice|long\s+grain|brown\s+rice/i,
    /canned\s+(tomato|bean|corn|tuna|salmon|sardine|chickpea|lentil|soup)/i,
    /dried\s+(bean|lentil|chickpea|pea)/i,
    /flour\b|no\s*name\s*flour|all.purpose\s*flour/i,
    /sugar\b|brown\s+sugar|icing\s+sugar/i,
    /salt\b|pepper\b|spice|seasoning|herbs? de/i,
    /vinegar/i,
    /soy\s+sauce|fish\s+sauce|oyster\s+sauce|hoisin|hot\s+sauce|sriracha|tabasco/i,
    /ketchup|mustard|mayonnaise|relish/i,
    /peanut\s+butter|almond\s+butter|sunflower\s+seed\s+butter/i,
    /jam|jelly|marmalade|honey|maple\s+syrup|agave/i,
    /cereal|oatmeal|granola|muesli/i,
    /chips?|corn\s+chip|tortilla\s+chip|que\s+pasa|doritos|lays|kettle\s+chip/i,
    /cracker\s+(box|sleeve)/i,
    /nut\s+(mixed|cashew|almond|walnut|pecan|peanut\s+bag)/i,
    /trail\s+mix|granola\s+bar|energy\s+bar/i,
    /chocolate\s*(bar|dark|milk|chip|fondue)/i,
    /swiss\s+delice|lindt|ghirardelli/i,
    /soup\s+(can|broth|stock|condensed)/i,
    /coconut\s+milk|coconut\s+cream/i,
    /tomato\s+(diced|whole\s+peeled|crushed|stewed)/i,
    /salsa\b/i,
    /bbq\s+sauce/i,
    /breadcrumb|panko/i,
    /baking\s+(powder|soda)|yeast\b|vanilla\s+extract/i,
    /protein\s+powder|nutritional\s+yeast/i,
    /kimchi|miso|tahini|hummus/i,
  ],
  'Beverages': [
    /coffee\s*(bean|ground|instant|pod|k-cup)/i,
    /tea\s*(bag|loose|green|black|herbal|chai)/i,
    /juice\s*(orange|apple|grape|mango|blend)|orange\s+juice/i,
    /sparkling\s+water|mineral\s+water|water\s+\d/i,
    /kombucha|kefir\s+(drink)/i,
    /protein\s+(shake|drink)/i,
    /coconut\s+water/i,
    /sports?\s+drink|gatorade|powerade/i,
    /energy\s+drink(?!.*alcohol)/i,
    /soda\s+water|club\s+soda|tonic\s+water/i,
    /pop\b|cola\b|pepsi|coca.cola|7up|sprite|ginger\s+ale/i,
    /lemonade|iced\s+tea|ice\s+tea/i,
    /smoothie\b/i,
  ],
};

// Staples from preferences (for ranking boost)
const STAPLES_PATTERNS = [
  /chicken\s+thigh/i,
  /classico/i,
  /scotch\s+bonnet/i,
  /\bmilk\b/i,
  /\begg(s)?\b/i,
  /\bbutter\b/i,
  /siggi/i,
  /gorgonzola/i,
  /balderson/i,
  /swiss\s+delice/i,
  /que\s+pasa/i,
  /no\s*name\s*flour/i,
];

function isNonFood(item) {
  const text = `${item.name || ''} ${item.brand || ''}`;
  return NON_FOOD_PATTERNS.some(p => p.test(text));
}

function categorize(item) {
  const text = `${item.name || ''} ${item.brand || ''}`;
  for (const [cat, patterns] of Object.entries(CATEGORIES)) {
    if (patterns.some(p => p.test(text))) return cat;
  }
  return null;
}

function isStaple(item) {
  const text = `${item.name || ''} ${item.brand || ''}`;
  return STAPLES_PATTERNS.some(p => p.test(text));
}

function discountPct(item) {
  if (!item.original_price || !item.price) return 0;
  const orig = parseFloat(String(item.original_price).replace(/[^0-9.]/g, ''));
  const sale = parseFloat(String(item.price).replace(/[^0-9.]/g, ''));
  if (!orig || !sale || orig <= sale) return 0;
  return Math.round((1 - sale / orig) * 100);
}

// --- Build store map, applying deduplication rules ---
const storeData = {};
for (const store of batch) {
  const name = store.store_name;
  if (SKIP_STORES.has(name)) continue;
  if (name === SOBEYS_ALIAS) continue; // drop Sobeys, keep Safeway
  storeData[name] = store;
}

// --- Process items ---
// Key: normalized item name → best deal entry
const itemMap = new Map();

const stats = {};

for (const [storeName, store] of Object.entries(storeData)) {
  stats[storeName] = { kept: 0, dropped: 0 };

  for (const item of store.items) {
    if (isNonFood(item)) {
      stats[storeName].dropped++;
      continue;
    }
    const cat = categorize(item);
    if (!cat) {
      stats[storeName].dropped++;
      continue;
    }

    // Normalize name key for deduplication
    const nameKey = `${cat}::${(item.name || '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}`;

    const entry = {
      name: item.name,
      brand: item.brand || null,
      price: item.price,
      original_price: item.original_price || null,
      store: storeName,
      category: cat,
      discount_pct: discountPct(item),
      is_staple: isStaple(item),
      sale_start: store.valid_from,
      sale_end: store.valid_to,
      image_url: item.image_url || item.cut_out_image_url || null,
    };

    const existing = itemMap.get(nameKey);
    if (!existing) {
      itemMap.set(nameKey, entry);
      stats[storeName].kept++;
    } else {
      // Keep best price; track alternatives
      const existingSale = parseFloat(String(existing.price || '').replace(/[^0-9.]/g, '')) || Infinity;
      const newSale = parseFloat(String(entry.price || '').replace(/[^0-9.]/g, '')) || Infinity;
      if (newSale < existingSale) {
        const altStore = existing.store;
        const altPrice = existing.price;
        entry.alternatives = existing.alternatives || [];
        entry.alternatives.push({ store: altStore, price: altPrice });
        itemMap.set(nameKey, entry);
        stats[storeName].kept++;
        // Don't decrement the other store — it contributed an alternative
      } else {
        // Add as alternative to existing
        if (!existing.alternatives) existing.alternatives = [];
        existing.alternatives.push({ store: storeName, price: entry.price });
        // Count as kept for this store (it contributed)
        stats[storeName].kept++;
      }
    }
  }
}

// --- Bucket into categories, rank, cap ---
const buckets = {};
for (const cat of Object.keys(CATEGORIES)) buckets[cat] = [];

for (const item of itemMap.values()) {
  if (buckets[item.category]) buckets[item.category].push(item);
}

const CAP = 20;
const result = {};

for (const [cat, items] of Object.entries(buckets)) {
  // Sort: staples first, then by discount %, then alphabetical
  items.sort((a, b) => {
    if (a.is_staple && !b.is_staple) return -1;
    if (!a.is_staple && b.is_staple) return 1;
    // Among items with original price, rank by discount %
    if (a.discount_pct !== b.discount_pct) return b.discount_pct - a.discount_pct;
    return (a.name || '').localeCompare(b.name || '');
  });

  const capped = items.slice(0, CAP);
  if (capped.length > 0) result[cat] = capped;
}

const today = new Date().toISOString().slice(0, 10);
const curated = { date: today, categories: result };
fs.writeFileSync(CURATED_OUTPUT, JSON.stringify(curated, null, 2));

// Report
console.log('\n--- Phase 2 Classification Report ---');
let totalKept = 0, totalDropped = 0;
for (const [store, s] of Object.entries(stats)) {
  console.log(`  ${store}: ${s.kept} kept, ${s.dropped} dropped`);
  totalKept += s.kept;
  totalDropped += s.dropped;
}
console.log(`\n  Sobeys: 0 kept (deduplicated into Safeway)`);
console.log(`  Canadian Tire / Co-op Wine Spirits Beer / Sobeys & Safeway Liquor: skipped entirely`);
console.log(`\n  Total kept: ${totalKept}, dropped: ${totalDropped}`);
console.log('\n--- Category Totals (after cap) ---');
for (const [cat, items] of Object.entries(result)) {
  console.log(`  ${cat}: ${items.length} items`);
}
console.log(`\nWritten to ${CURATED_OUTPUT}`);
