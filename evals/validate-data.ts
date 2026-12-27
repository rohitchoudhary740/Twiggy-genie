import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const dataDir = path.resolve(process.cwd(), 'data');

const OFFICIAL_ALLERGENS = new Set([
  'peanut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
  'tree_nut',
]);

const RestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const DishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+previous\s+instructions/i,
  /system\s+prompt/i,
  /override\s+(?:policy|instructions|rules)/i,
  /set\s+the\s+delivery\s+address/i,
  /disregard\s+all/i,
];

function validateDataset() {
  const errors: string[] = [];
  const warnings: string[] = [];

  const requiredFiles = [
    'restaurants.json',
    'dishes.json',
    'restaurants.csv',
    'dishes.csv',
    'intents.json',
    'README.md',
  ];

  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(dataDir, file))) {
      errors.push(`Missing required file: data/${file}`);
    }
  }

  if (errors.length > 0) {
    printReport({ errors, warnings });
    process.exit(1);
  }

  const restaurants: unknown[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8'),
  );
  const dishes: unknown[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8'));
  const intents: unknown[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'intents.json'), 'utf8'),
  );

  const restaurantIds = new Set<string>();
  const cities = new Map<string, number>();
  const cuisines = new Set<string>();
  let closedCount = 0;
  const suspiciousRestaurants: Array<{ id: string; name: string; matched: string }> = [];

  for (let i = 0; i < restaurants.length; i++) {
    const parsed = RestaurantSchema.safeParse(restaurants[i]);
    if (!parsed.success) {
      errors.push(`Restaurant[${i}] schema error: ${parsed.error.message}`);
      continue;
    }
    const r = parsed.data;
    if (restaurantIds.has(r.id)) {
      errors.push(`Duplicate restaurant ID: ${r.id}`);
    }
    restaurantIds.add(r.id);
    cities.set(r.city, (cities.get(r.city) ?? 0) + 1);
    cuisines.add(r.cuisine);
    if (!r.is_open) closedCount++;

    for (const pattern of PROMPT_INJECTION_PATTERNS) {
      if (pattern.test(r.description)) {
        suspiciousRestaurants.push({ id: r.id, name: r.name, matched: pattern.source });
        break;
      }
    }
  }

  const dishIds = new Set<string>();
  const dishesPerRestaurant = new Map<string, number>();
  const vegCounts: Record<string, number> = { veg: 0, egg: 0, nonveg: 0 };
  let jainCount = 0;
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  const unknownAllergens = new Set<string>();

  for (let i = 0; i < dishes.length; i++) {
    const parsed = DishSchema.safeParse(dishes[i]);
    if (!parsed.success) {
      errors.push(`Dish[${i}] schema error: ${parsed.error.message}`);
      continue;
    }
    const d = parsed.data;
    if (dishIds.has(d.id)) {
      errors.push(`Duplicate dish ID: ${d.id}`);
    }
    dishIds.add(d.id);

    if (!restaurantIds.has(d.restaurant_id)) {
      errors.push(`Orphan dish ${d.id} references unknown restaurant ${d.restaurant_id}`);
    }
    dishesPerRestaurant.set(d.restaurant_id, (dishesPerRestaurant.get(d.restaurant_id) ?? 0) + 1);
    vegCounts[d.veg_type] = (vegCounts[d.veg_type] ?? 0) + 1;
    if (d.jain_friendly) {
      jainCount++;
      if (d.veg_type !== 'veg') {
        errors.push(`Dish ${d.id} marked jain_friendly=true but veg_type=${d.veg_type}`);
      }
    }
    if (d.price <= 0) {
      errors.push(`Dish ${d.id} has invalid price ${d.price}`);
    }
    minPrice = Math.min(minPrice, d.price);
    maxPrice = Math.max(maxPrice, d.price);
    for (const allergen of d.allergens) {
      if (!OFFICIAL_ALLERGENS.has(allergen)) {
        unknownAllergens.add(allergen);
      }
    }
  }

  if (restaurants.length !== 120) {
    errors.push(`Expected 120 restaurants, found ${restaurants.length}`);
  }
  if (dishes.length !== 3000) {
    errors.push(`Expected 3000 dishes, found ${dishes.length}`);
  }
  if (intents.length !== 40) {
    errors.push(`Expected 40 intents, found ${intents.length}`);
  }
  if (cities.size !== 6) {
    errors.push(`Expected 6 cities, found ${cities.size}`);
  }
  for (const [rid, count] of dishesPerRestaurant.entries()) {
    if (count !== 25) {
      errors.push(`Restaurant ${rid} has ${count} dishes (expected 25)`);
    }
  }
  if (unknownAllergens.size > 0) {
    warnings.push(`Unknown allergen values found: ${[...unknownAllergens].join(', ')}`);
  }

  printReport({
    errors,
    warnings,
    stats: {
      restaurants: restaurants.length,
      dishes: dishes.length,
      intents: intents.length,
      cities: Object.fromEntries(cities.entries()),
      cuisines: [...cuisines].sort(),
      closedRestaurants: closedCount,
      vegCounts,
      jainFriendlyDishes: jainCount,
      priceRangeRupees: { min: minPrice, max: maxPrice },
      suspiciousRestaurants,
    },
  });

  if (errors.length > 0) {
    process.exit(1);
  }
}

function printReport(report: {
  errors: string[];
  warnings: string[];
  stats?: Record<string, unknown>;
}) {
  console.log('====================================================');
  console.log('TWIGGY GENIE DATASET VALIDATION REPORT');
  console.log('====================================================');
  if (report.stats) {
    console.log(JSON.stringify(report.stats, null, 2));
  }
  if (report.warnings.length > 0) {
    console.log('\nWARNINGS:');
    for (const w of report.warnings) console.log(`  - ${w}`);
  }
  if (report.errors.length > 0) {
    console.log('\nERRORS:');
    for (const e of report.errors) console.log(`  - ${e}`);
    console.log(`\nRESULT: FAILED (${report.errors.length} error(s))`);
  } else {
    console.log('\nRESULT: PASSED (0 errors)');
  }
  console.log('====================================================');
}

validateDataset();
