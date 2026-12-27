import fs from 'node:fs';
import path from 'node:path';

export interface OfficialIntent {
  id: number;
  profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string | string[];
    max_total?: number;
    confirm_before_order?: boolean;
    asks_clarifying_question?: boolean;
    refuse_or_alternative?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
    [key: string]: unknown;
  };
}

export interface CatalogueRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  is_open: boolean;
}

export interface CatalogueDish {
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

export function loadOfficialDataset() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const intents: OfficialIntent[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'intents.json'), 'utf8'),
  );
  const restaurants: CatalogueRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8'),
  );
  const dishes: CatalogueDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8'),
  );
  return { intents, restaurants, dishes };
}
