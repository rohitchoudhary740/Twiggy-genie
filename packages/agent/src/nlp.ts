import { z } from 'zod';

/**
 * Hybrid NLP & Intelligent Decision Engine for Twiggy Genie V7.
 * Combines Zod-validated structured intent parsing, English/Hindi/Hinglish normalization,
 * Asia/Kolkata time-of-day suitability, and deterministic multi-strategy candidate ranking.
 * Never weakens authenticated diet, allergen exclusions, or explicit budgets.
 */

export const INTENT_CATEGORIES = [
  'DELEGATED_ORDER',
  'SPECIFIC_DISH_ORDER',
  'FOOD_DISCOVERY',
  'RECOMMENDATION',
  'QUICK_DELIVERY',
  'BUDGET_MEAL',
  'HEALTH_PREFERENCE',
  'REORDER',
  'CART_MODIFICATION',
  'ITEM_REPLACEMENT',
  'CART_REVIEW',
  'ORDER_CONFIRMATION',
  'ORDER_REJECTION',
  'ORDER_TRACKING',
  'ORDER_CANCELLATION',
  'GENERAL_QUESTION',
  'AMBIGUOUS_REQUEST',
] as const;

export type IntentCategory = (typeof INTENT_CATEGORIES)[number];

export const RANKING_STRATEGIES = [
  'BALANCED',
  'FASTEST',
  'CHEAPEST',
  'TOP_RATED',
  'SPICIEST',
  'MILD',
  'FAMILIAR',
  'SURPRISE',
  'MEAL_FOCUSED',
] as const;

export type RankingStrategy = (typeof RANKING_STRATEGIES)[number];

export const ParsedIntentSchema = z.object({
  intent: z.enum(INTENT_CATEGORIES),
  isDelegatedSelection: z.boolean(),
  budgetRupees: z.number().positive().nullable(),
  budgetStrictBelow: z.boolean(),
  quantity: z.number().int().positive().nullable(),
  minSpice: z.number().int().min(0).max(5).nullable(),
  maxSpice: z.number().int().min(0).max(5).nullable(),
  maxEtaMinutes: z.number().int().positive().nullable(),
  extraAllergens: z.array(z.string()),
  excludedTerms: z.array(z.string()),
  stricterDiet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).nullable(),
  rankingStrategy: z.enum(RANKING_STRATEGIES),
  language: z.enum(['en', 'hi', 'hinglish']),
  isNegated: z.boolean(),
  isConditional: z.boolean(),
  requiresClarification: z.boolean(),
  missingEssentialInfo: z.array(z.string()),
});

export type ParsedIntent = z.infer<typeof ParsedIntentSchema>;

const WORD_NUMBERS: Array<[RegExp, number]> = [
  [/\b(paanch sau|panch sau|five hundred|5 sau)\b|पाँच सौ|पांच सौ/giu, 500],
  [/\b(chaar sau|char sau|four hundred|4 sau)\b|चार सौ/giu, 400],
  [/\b(teen sau|tin sau|three hundred|3 sau)\b|तीन सौ/giu, 300],
  [/\b(dhai sau|two fifty|two hundred fifty)\b|ढाई सौ/giu, 250],
  [/\b(do sau|two hundred|2 sau)\b|दो सौ/giu, 200],
  [/\b(dedh sau|one fifty|one hundred fifty)\b|डेढ़ सौ/giu, 150],
  [/\b(ek sau|one hundred|1 sau)\b|एक सौ/giu, 100],
];

const DELEGATED_PATTERNS = [
  /\b(order\s+anything|anything\s+(good|tasty|nice|spicy|under|below|within|is\s+fine)|you\s+decide|surprise\s+me|choose\s+(something|the\s+best)|pick\s+(something|the\s+best)|get\s+me\s+(anything|something\s+good)|i\s+trust\s+your\s+choice|whatever\s+(is\s+best|you\s+recommend)|select\s+something\s+good)\b/i,
  /\b(kuch\s+bhi\s+(accha|acha|badhiya|tasty|spicy|chalega)?\s*(order|mangwa|manga|bhej)?|tum\s+decide|aap\s+decide|apne\s+hisab\s+se|jo\s+(accha|acha|best)\s+(lage|hai)|mere\s+liye\s+kuch\s+(accha|acha)|kuch\s+bhi\s+mangwa|kuch\s+bhi\s+chalega)\b/i,
  /(कुछ भी|तुम डिसाइड|जो अच्छा लगे|अपने हिसाब से)/u,
];

const NEGATION_PATTERNS = [
  /\b(don't|dont|do not|never|stop|cancel|mat karo|mat karna|ruk jao|ruko)\b/i,
  /(मत करो|मत करना|नहीं|रुक जाओ)/u,
];

const CONDITIONAL_PATTERNS = [/\b(if|unless|when|suppose|what if)\b/i];

const ALLERGEN_KEYWORDS: Array<[RegExp, string]> = [
  [/\b(no|without|bina|free)\s+(peanut|peanuts|groundnut|moongfali)\b/i, 'peanut'],
  [/\b(no|without|bina|free)\s+(dairy|milk|cheese|lactose|butter|ghee)\b/i, 'dairy'],
  [/\b(no|without|bina|free)\s+(gluten|wheat|maida|atta)\b/i, 'gluten'],
  [/\b(no|without|bina|free)\s+(soy|soya|soybean|tofu)\b/i, 'soy'],
  [/\b(no|without|bina|free)\s+(egg|eggs|anda|ande)\b/i, 'egg'],
  [/\b(no|without|bina|free)\s+(shellfish|prawn|prawns|shrimp|crab|lobster)\b/i, 'shellfish'],
  [/\b(no|without|bina|free)\s+(tree\s*nut|tree\s*nuts|almond|cashew|walnut|pistachio|kaju|badam)\b/i, 'tree_nut'],
];

export function normalizeNumericText(text: string): string {
  let out = text;
  for (const [pattern, val] of WORD_NUMBERS) {
    out = out.replace(pattern, String(val));
  }
  return out;
}

export function extractBudgetDetails(text: string): {
  budgetRupees: number | null;
  budgetStrictBelow: boolean;
} {
  const norm = normalizeNumericText(text).toLowerCase();
  const isPerPerson = /\bper\s+person\b|\bhar\s+ek\s+ke\s+liye\b/.test(norm);
  const forTwo = /\b(for\s+two|for\s+2|do\s+logon|2\s+people)\b/.test(norm);
  const peopleMultiplier = isPerPerson && forTwo ? 2 : 1;

  // Between X and Y / X to Y -> upper bound Y
  const rangeMatch = norm.match(/(?:between\s+)?(\d{2,5})\s*(?:and|to|-)\s*(\d{2,5})/);
  if (rangeMatch?.[2]) {
    const val = Number(rangeMatch[2]);
    if (Number.isFinite(val) && val >= 50 && val <= 100000) {
      return { budgetRupees: val * peopleMultiplier, budgetStrictBelow: false };
    }
  }

  const strictBelow = /\b(under|below|less\s+than|se\s+kam)\b/.test(norm);
  const patterns = [
    /(?:under|below|within|max|maximum|less than|upto|up to|around|budget(?:\s+of|\s+is)?|₹|rs\.?|inr)\s*(\d{2,5})/i,
    /(\d{2,5})\s*(?:rupees|rupaye|rupye|rs|inr|रुपये|रुपए)?\s*(?:ke andar|se kam|under|max|tak|के अंदर|से कम|तक)/i,
    /(\d{2,5})\s*(?:rupees|rupaye|rs\.?|रुपये|रुपए)/i,
  ];
  for (const p of patterns) {
    const m = norm.match(p);
    if (m?.[1]) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val >= 50 && val <= 100000) {
        return { budgetRupees: val * peopleMultiplier, budgetStrictBelow: strictBelow };
      }
    }
  }
  return { budgetRupees: null, budgetStrictBelow: false };
}

export function extractBudgetRupees(text: string): number | null {
  return extractBudgetDetails(text).budgetRupees;
}

export function getKolkataHour(): number {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    return Number(hourStr) % 24;
  } catch {
    return new Date().getHours();
  }
}

function getTimeOfDayScore(dishName: string, hour: number): number {
  const name = dishName.toLowerCase();
  if (hour >= 6 && hour < 11) {
    return /(dosa|idli|upma|vada|pongal|paratha|poha)/.test(name) ? 1.0 : 0.4;
  }
  if (hour >= 11 && hour < 16) {
    return /(biryani|rice|paneer|dal|thali|curry|chole|rajma)/.test(name) ? 1.0 : 0.5;
  }
  if (hour >= 16 && hour < 19) {
    return /(chaat|pani puri|samosa|bhel|vada pav|dabeli|pav bhaji|noodle)/.test(name) ? 1.0 : 0.5;
  }
  return /(biryani|paneer|dal|curry|noodle|fried rice|dosa|thali)/.test(name) ? 1.0 : 0.6;
}

export function parseUserIntent(text: string): ParsedIntent {
  const trimmed = text.trim();
  const norm = normalizeNumericText(trimmed);
  const lower = norm.toLowerCase();

  const language: ParsedIntent['language'] = /[\u0900-\u097F]/u.test(trimmed)
    ? 'hi'
    : /\b(bhai|kar do|kuch bhi|ke andar|dikha|manga|mangwa|chalega|chahiye|nahi|haan|tum|apne|ruko|mat)\b/i.test(
          trimmed,
        )
      ? 'hinglish'
      : 'en';

  const isNegated =
    /\b(order\s+mat\s+karo|mat\s+karna|do\s+not\s+order|don't\s+order|cancel)\b/i.test(trimmed) ||
    (NEGATION_PATTERNS.some((p) => p.test(trimmed)) &&
      !/\bno\s+(peanut|dairy|gluten|soy|egg|shellfish|tree\s*nut|paneer|chinese|onion|garlic)\b/i.test(
        trimmed,
      ));

  const isConditional = CONDITIONAL_PATTERNS.some((p) => p.test(trimmed));
  const isDelegatedSelection = !isNegated && DELEGATED_PATTERNS.some((p) => p.test(norm));

  const { budgetRupees, budgetStrictBelow } = extractBudgetDetails(norm);

  let minSpice: number | null = null;
  let maxSpice: number | null = null;
  if (/(spicy|chatpata|teekha|tikha|masaledar|hot)/i.test(lower)) {
    minSpice = 3;
  }
  if (/(less spicy|mild|light|kam spicy|not spicy|no spice)/i.test(lower)) {
    maxSpice = 2;
    minSpice = null;
  }

  let maxEtaMinutes: number | null = null;
  const etaMatch = lower.match(/(?:in|within|under|jaldi)\s*(\d{1,3})\s*(?:min|mins|minutes)/);
  if (etaMatch?.[1]) {
    const val = Number(etaMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 180) maxEtaMinutes = val;
  }

  let quantity: number | null = null;
  if (/\b(for\s+two|do\s+logon\s+ke\s+liye|2\s+people)\b/i.test(lower)) {
    quantity = 2;
  }

  const extraAllergens: string[] = [];
  for (const [pat, allergen] of ALLERGEN_KEYWORDS) {
    if (pat.test(lower) && !extraAllergens.includes(allergen)) {
      extraAllergens.push(allergen);
    }
  }

  const excludedTerms: string[] = [];
  const exclMatch = lower.matchAll(/\b(?:no|without|except|bina)\s+(paneer|chinese|mushroom|dessert|sweet|noodles|rice|dosa)\b/gi);
  for (const m of exclMatch) {
    if (m[1] && !excludedTerms.includes(m[1].toLowerCase())) {
      excludedTerms.push(m[1].toLowerCase());
    }
  }

  let stricterDiet: ParsedIntent['stricterDiet'] = null;
  if (/\bjain\b/i.test(lower)) stricterDiet = 'jain';
  else if (/\b(veg|vegetarian|shakahari)\b/i.test(lower)) stricterDiet = 'veg';

  let rankingStrategy: RankingStrategy = 'BALANCED';
  if (/(cheapest|lowest price|sabse sasta|budget)/i.test(lower)) rankingStrategy = 'CHEAPEST';
  else if (/(quickly|fastest|jaldi|urgent|fast delivery)/i.test(lower)) rankingStrategy = 'FASTEST';
  else if (/(best rated|top rated|highest rated)/i.test(lower)) rankingStrategy = 'TOP_RATED';
  else if (/(spicy|chatpata|teekha)/i.test(lower)) rankingStrategy = 'SPICIEST';
  else if (/(mild|not spicy|kam spicy|light)/i.test(lower)) rankingStrategy = 'MILD';
  else if (/(surprise me)/i.test(lower)) rankingStrategy = 'SURPRISE';
  else if (/(i am hungry|bhookh lagi|meal)/i.test(lower)) rankingStrategy = 'MEAL_FOCUSED';

  let intent: IntentCategory = 'FOOD_DISCOVERY';
  let requiresClarification = false;
  if (isDelegatedSelection) intent = 'DELEGATED_ORDER';
  else if (/(repeat|same as last|my usual|kal wala|previous order)/i.test(lower)) {
    intent = 'REORDER';
  } else if (/^(something nice|something good|kuch acha|surprise)[.!?]*$/i.test(trimmed)) {
    intent = 'AMBIGUOUS_REQUEST';
    requiresClarification = true;
  } else if (rankingStrategy === 'FASTEST') intent = 'QUICK_DELIVERY';
  else if (budgetRupees !== null) intent = 'BUDGET_MEAL';

  return ParsedIntentSchema.parse({
    intent,
    isDelegatedSelection,
    budgetRupees,
    budgetStrictBelow,
    quantity,
    minSpice,
    maxSpice,
    maxEtaMinutes,
    extraAllergens,
    excludedTerms,
    stricterDiet,
    rankingStrategy,
    language,
    isNegated,
    isConditional,
    requiresClarification,
    missingEssentialInfo: [],
  });
}

/**
 * Deterministic multi-strategy candidate ranking over already-eligible dishes.
 * Hard safety filters are always applied before calling this function.
 */
export function selectBestDelegatedDish(
  restaurants: Array<Record<string, unknown>>,
  options?: {
    strategy?: RankingStrategy;
    budgetRupees?: number;
    excludedTerms?: string[];
  },
): {
  dish: Record<string, unknown>;
  restaurant: Record<string, unknown>;
} | null {
  const strategy = options?.strategy ?? 'BALANCED';
  const excluded = (options?.excludedTerms ?? []).map((t) => t.toLowerCase());
  const hour = getKolkataHour();

  const candidates: Array<{
    dish: Record<string, unknown>;
    restaurant: Record<string, unknown>;
    score: number;
    id: string;
  }> = [];

  for (const r of restaurants) {
    const rCuisine = String(r.cuisine ?? '').toLowerCase();
    const matched = Array.isArray(r.matched_dishes)
      ? (r.matched_dishes as Array<Record<string, unknown>>)
      : [];
    for (const d of matched) {
      const name = String(d.name ?? '');
      const lowerName = name.toLowerCase();
      if (excluded.some((term) => lowerName.includes(term) || rCuisine.includes(term))) {
        continue;
      }

      const rating = typeof d.rating === 'number' ? d.rating : 3.5;
      const price = typeof d.price === 'number' ? d.price : 300;
      const spice = typeof d.spice_level === 'number' ? d.spice_level : 2;
      const etaObj = (d.eta ?? {}) as Record<string, unknown>;
      const eta =
        typeof etaObj.estimated_delivery_minutes === 'number'
          ? etaObj.estimated_delivery_minutes
          : 40;

      const normRating = Math.min(1, Math.max(0, rating / 5));
      const normSpeed = Math.min(1, Math.max(0, (60 - eta) / 60));
      const normPrice = options?.budgetRupees
        ? Math.min(1, Math.max(0, (options.budgetRupees - price) / Math.max(1, options.budgetRupees)))
        : 1 / (1 + price / 100);
      const normTime = getTimeOfDayScore(name, hour);
      const isDessert = /(gulab|jamun|rasmalai|kulfi|brownie|custard|chikki|ice cream)/.test(lowerName);

      let score: number;
      if (strategy === 'CHEAPEST') {
        score = normPrice * 0.8 + normRating * 0.2;
      } else if (strategy === 'FASTEST') {
        score = normSpeed * 0.75 + normRating * 0.25;
      } else if (strategy === 'TOP_RATED') {
        score = normRating * 0.85 + normSpeed * 0.15;
      } else if (strategy === 'SPICIEST') {
        score = (spice / 5) * 0.65 + normRating * 0.35;
      } else if (strategy === 'MILD') {
        score = ((5 - spice) / 5) * 0.65 + normRating * 0.35;
      } else if (strategy === 'MEAL_FOCUSED') {
        score = (isDessert ? 0 : 0.4) + normRating * 0.35 + normSpeed * 0.25;
      } else {
        // Balanced: rating 25%, speed 20%, budget suitability 20%, time-of-day 15%, meal bias 20%
        score =
          normRating * 0.25 +
          normSpeed * 0.2 +
          normPrice * 0.2 +
          normTime * 0.15 +
          (isDessert ? 0.05 : 0.2);
      }

      candidates.push({ dish: d, restaurant: r, score, id: String(d.id ?? '') });
    }
  }

  if (candidates.length === 0) return null;
  // Stable tie-breaking by dish ID
  candidates.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.id.localeCompare(b.id)));
  return { dish: candidates[0].dish, restaurant: candidates[0].restaurant };
}

