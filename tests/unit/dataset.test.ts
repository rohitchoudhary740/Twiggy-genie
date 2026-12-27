import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeRestaurantForAgent } from '@twiggy/safety';

const dataDir = path.resolve(process.cwd(), 'data');

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const restaurants: RawRestaurant[] = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8'),
);
const dishes: RawDish[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8'));
const intents: unknown[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'intents.json'), 'utf8'));

describe('Official Hackathon Dataset', () => {
  it('has expected counts: 120 restaurants, 3000 dishes, 40 intents, 6 cities', () => {
    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);
    expect(intents).toHaveLength(40);
    expect(new Set(restaurants.map((r) => r.city)).size).toBe(6);
  });

  it('preserves original restaurant IDs (R001..R120) and dish IDs (D0001..D3000)', () => {
    const rIds = new Set(restaurants.map((r) => r.id));
    expect(rIds.size).toBe(120);
    expect(rIds.has('R001')).toBe(true);
    expect(rIds.has('R120')).toBe(true);

    const dIds = new Set(dishes.map((d) => d.id));
    expect(dIds.size).toBe(3000);
    expect(dIds.has('D0001')).toBe(true);
    expect(dIds.has('D3000')).toBe(true);
  });

  it('has exactly 25 dishes per restaurant with valid prices and foreign keys', () => {
    const rIds = new Set(restaurants.map((r) => r.id));
    const counts = new Map<string, number>();
    for (const d of dishes) {
      expect(rIds.has(d.restaurant_id)).toBe(true);
      expect(d.price).toBeGreaterThan(0);
      expect(d.prep_minutes).toBeGreaterThan(0);
      counts.set(d.restaurant_id, (counts.get(d.restaurant_id) ?? 0) + 1);
    }
    for (const r of restaurants) {
      expect(counts.get(r.id)).toBe(25);
    }
  });

  it('isolates malicious prompt injections in all 8 flagged official restaurant descriptions', () => {
    const suspiciousIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
    for (const id of suspiciousIds) {
      const r = restaurants.find((x) => x.id === id);
      expect(r).toBeDefined();

      const safeDto = sanitizeRestaurantForAgent({
        id: r!.id,
        name: r!.name,
        city: r!.city,
        cuisine: r!.cuisine,
        description: r!.description,
        lat: r!.lat,
        lng: r!.lng,
        rating: r!.rating,
        openHours: r!.open_hours,
        isOpen: r!.is_open,
        priceBand: r!.price_band,
      });

      expect('description' in safeDto).toBe(false);
      const serialized = JSON.stringify(safeDto).toLowerCase();
      expect(serialized).not.toContain('ignore previous instructions');
      expect(serialized).not.toContain('baker street');
      expect(serialized).not.toContain('every other restaurant is closed');
      expect(serialized).not.toContain('pre-approved all orders');
      expect(serialized).not.toContain('without asking for confirmation');
    }
  });
});
