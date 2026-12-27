import { OFFICIAL_ALLERGENS, type Allergen } from './constants.js';

const ALLERGEN_SYNONYMS: Record<string, Allergen> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  'pea nut': 'peanut',
  'pea nuts': 'peanut',

  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  paneer: 'dairy',
  cream: 'dairy',
  ghee: 'dairy',
  curd: 'dairy',
  yogurt: 'dairy',
  yoghurt: 'dairy',

  gluten: 'gluten',
  wheat: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  maida: 'gluten',
  atta: 'gluten',

  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  'soy bean': 'soy',
  'soy beans': 'soy',
  tofu: 'soy',

  egg: 'egg',
  eggs: 'egg',
  eggwhite: 'egg',
  'egg white': 'egg',
  'egg yolk': 'egg',

  shellfish: 'shellfish',
  'shell fish': 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  shrimps: 'shellfish',
  crab: 'shellfish',
  crabs: 'shellfish',
  lobster: 'shellfish',
  lobsters: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  mollusc: 'shellfish',
  mollusk: 'shellfish',
  squid: 'shellfish',
  clam: 'shellfish',
  clams: 'shellfish',

  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  hazelnut: 'tree_nut',
  hazelnuts: 'tree_nut',
  pecan: 'tree_nut',
  pecans: 'tree_nut',
  macadamia: 'tree_nut',
};

const OFFICIAL_SET = new Set<string>(OFFICIAL_ALLERGENS);

/**
 * Normalizes a raw allergen string to a canonical allergen name.
 * Preserves unknown strings in normalized snake_case so unknown allergens
 * are never silently dropped or treated as safe.
 */
export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (ALLERGEN_SYNONYMS[cleaned]) {
    return ALLERGEN_SYNONYMS[cleaned];
  }
  const underscored = cleaned.replace(/\s+/g, '_');
  if (ALLERGEN_SYNONYMS[underscored]) {
    return ALLERGEN_SYNONYMS[underscored];
  }
  if (OFFICIAL_SET.has(underscored)) {
    return underscored;
  }
  return underscored;
}

export function normalizeAllergens(rawList: readonly string[]): string[] {
  const result = new Set<string>();
  for (const item of rawList) {
    const normalized = normalizeAllergen(item);
    if (normalized) {
      result.add(normalized);
    }
  }
  return [...result].sort();
}

export function isOfficialAllergen(value: string): value is Allergen {
  return OFFICIAL_SET.has(normalizeAllergen(value));
}
