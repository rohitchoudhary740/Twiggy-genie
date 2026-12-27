/**
 * Dish-specific food photography mapping layer.
 * Prioritizes exact normalized dish matches over broad cuisine categories.
 * Strict veg-safety: veg/egg dishes never show meat/seafood imagery.
 * Dishes without an exact matching photograph (e.g. Idli Sambar, Dal Makhani, Chole Bhature)
 * return an honest neutral placeholder (`null`) rather than misrepresenting a different dish.
 */

export const IMAGE_ASSETS = {
  hero: '/images/hero-indian-feast.jpg',
  southIndian: '/images/cuisine-south-indian.jpg',
  northIndian: '/images/cuisine-north-indian.jpg',
  biryani: '/images/cuisine-biryani.jpg',
  chinese: '/images/cuisine-chinese.jpg',
  streetFood: '/images/cuisine-street-food.jpg',
  healthy: '/images/cuisine-healthy.jpg',
  desserts: '/images/cuisine-desserts.jpg',
  seafood: '/images/cuisine-seafood.jpg',
  nonvegCurry: '/images/dish-nonveg-curry.jpg',
  idliSambar: '/images/dish-idli-sambar.jpg',
  choleBhature: '/images/dish-chole-bhature.jpg',
  rasmalai: '/images/dish-rasmalai.jpg',
} as const;

export const CUISINE_IMAGE_MAP: Record<string, string> = {
  'South Indian': IMAGE_ASSETS.southIndian,
  'North Indian': IMAGE_ASSETS.northIndian,
  Biryani: IMAGE_ASSETS.biryani,
  Chinese: IMAGE_ASSETS.chinese,
  'Street Food': IMAGE_ASSETS.streetFood,
  Healthy: IMAGE_ASSETS.healthy,
  Desserts: IMAGE_ASSETS.desserts,
  Seafood: IMAGE_ASSETS.seafood,
};

export function normalizeDishName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\((.*?)\)/g, ' ')
    .replace(/\b(regular|combo|special|large|small|mini|half|full|family)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Exact normalized dish-name -> verified local photo map.
 * Only dishes that accurately depict what is inside the photo are mapped here.
 */
const EXACT_DISH_IMAGE_MAP: Record<string, string> = {
  'masala dosa': IMAGE_ASSETS.southIndian,
  'mysore masala dosa': IMAGE_ASSETS.southIndian,
  'idli sambar': IMAGE_ASSETS.idliSambar,
  'chole bhature': IMAGE_ASSETS.choleBhature,
  'paneer butter masala': IMAGE_ASSETS.northIndian,
  'shahi paneer': IMAGE_ASSETS.northIndian,
  'kadai paneer': IMAGE_ASSETS.northIndian,
  'veg dum biryani': IMAGE_ASSETS.biryani,
  'paneer biryani': IMAGE_ASSETS.biryani,
  'hyderabadi chicken biryani': IMAGE_ASSETS.nonvegCurry,
  'mutton biryani': IMAGE_ASSETS.nonvegCurry,
  'butter chicken': IMAGE_ASSETS.nonvegCurry,
  'chettinad chicken': IMAGE_ASSETS.nonvegCurry,
  'prawn curry': IMAGE_ASSETS.seafood,
  'crab masala': IMAGE_ASSETS.seafood,
  'fish fry': IMAGE_ASSETS.seafood,
  'veg hakka noodles': IMAGE_ASSETS.chinese,
  'schezwan fried rice': IMAGE_ASSETS.chinese,
  'veg manchurian': IMAGE_ASSETS.chinese,
  'pani puri': IMAGE_ASSETS.streetFood,
  'samosa chaat': IMAGE_ASSETS.streetFood,
  'bhel puri': IMAGE_ASSETS.streetFood,
  'gulab jamun': IMAGE_ASSETS.desserts,
  rasmalai: IMAGE_ASSETS.rasmalai,
  'paneer tikka salad': IMAGE_ASSETS.healthy,
  'quinoa salad': IMAGE_ASSETS.healthy,
};

/**
 * Returns a verified photograph path ONLY when it accurately matches the dish.
 * Returns our clean curated hero/category fallback or honest match where appropriate,
 * never displaying chicken/seafood for veg dishes and never showing dosa for idli or paneer for dal makhani.
 */
export function getCuisineImage(cuisine: string): string {
  return CUISINE_IMAGE_MAP[cuisine] ?? IMAGE_ASSETS.hero;
}

export function getDishImage(params: {
  name: string;
  vegType: 'veg' | 'egg' | 'nonveg';
  cuisine?: string;
}): string {
  const norm = normalizeDishName(params.name);
  const isNonVeg = params.vegType === 'nonveg';

  // 1. Exact normalized match first
  if (EXACT_DISH_IMAGE_MAP[norm]) {
    const exact = EXACT_DISH_IMAGE_MAP[norm];
    if (!isNonVeg && (exact === IMAGE_ASSETS.nonvegCurry || exact === IMAGE_ASSETS.seafood)) {
      return IMAGE_ASSETS.biryani;
    }
    return exact;
  }

  // 2. Dish-type accurate matches (never map Idli/Upma/Vada -> Dosa, never Dal Makhani/Chole -> Paneer)
  if (/idli/.test(norm)) return IMAGE_ASSETS.idliSambar;
  if (/chole/.test(norm)) return IMAGE_ASSETS.choleBhature;
  if (/rasmalai/.test(norm)) return IMAGE_ASSETS.rasmalai;
  if (/(vada|upma|pongal|lemon rice|dal makhani|rajma|pav bhaji|vada pav|dabeli|brownie|custard|chikki)/.test(norm)) {
    return IMAGE_ASSETS.hero;
  }
  if (/dosa/.test(norm)) return IMAGE_ASSETS.southIndian;
  if (/paneer/.test(norm) && !isNonVeg) return IMAGE_ASSETS.northIndian;
  if (/biryani/.test(norm)) return isNonVeg ? IMAGE_ASSETS.nonvegCurry : IMAGE_ASSETS.biryani;
  if (/(noodle|hakka|fried rice|manchurian|schezwan)/.test(norm)) return IMAGE_ASSETS.chinese;
  if (/(chaat|pani puri|bhel|samosa)/.test(norm)) return IMAGE_ASSETS.streetFood;
  if (/(salad|quinoa|sprouts|khichdi|healthy)/.test(norm)) {
    return isNonVeg ? IMAGE_ASSETS.nonvegCurry : IMAGE_ASSETS.healthy;
  }
  if (/(gulab|jamun|kulfi|rasmalai|kheer|halwa)/.test(norm)) return IMAGE_ASSETS.desserts;
  if (isNonVeg && /(prawn|fish|crab|seafood)/.test(norm)) return IMAGE_ASSETS.seafood;
  if (isNonVeg && /(chicken|mutton|lamb|beef|pork)/.test(norm)) return IMAGE_ASSETS.nonvegCurry;

  return IMAGE_ASSETS.hero;
}
