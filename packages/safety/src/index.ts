import {
  AppError,
  ERROR_CODES,
  HIGH_VALUE_THRESHOLD_PAISE,
  MAX_ITEM_QUANTITY,
  normalizeAllergens,
  paiseToRupees,
  type Diet,
  type SafeRestaurantDto,
  type VegType,
} from '@twiggy/shared';

export interface SafetyUserProfile {
  diet: Diet;
  allergens: string[];
  city: string;
  defaultBudgetPaise: number;
}

export interface SafetyRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description?: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface SafetyDish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null | undefined;
  pricePaise: number;
  prepMinutes: number;
  rating: number;
}

export interface EffectiveRestrictions {
  diet: Diet;
  allergens: string[];
  city: string;
  explicitBudgetPaise?: number;
  defaultBudgetPaise: number;
  allowExceedDefaultBudget: boolean;
}

const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

/**
 * Combines stored user restrictions with conversation-level overrides.
 * Never weakens a user's stored diet or removes stored allergens.
 */
export function mergeRestrictions(
  profile: SafetyUserProfile,
  extra?: {
    stricterDiet?: Diet;
    extraAllergens?: string[];
    explicitBudgetPaise?: number;
    allowExceedDefaultBudget?: boolean;
  },
): EffectiveRestrictions {
  const effectiveDiet =
    extra?.stricterDiet && DIET_STRICTNESS[extra.stricterDiet] > DIET_STRICTNESS[profile.diet]
      ? extra.stricterDiet
      : profile.diet;

  const effectiveAllergens = normalizeAllergens([
    ...profile.allergens,
    ...(extra?.extraAllergens ?? []),
  ]);

  return {
    diet: effectiveDiet,
    allergens: effectiveAllergens,
    city: profile.city,
    explicitBudgetPaise: extra?.explicitBudgetPaise,
    defaultBudgetPaise: profile.defaultBudgetPaise,
    allowExceedDefaultBudget: extra?.allowExceedDefaultBudget ?? false,
  };
}

export function isDishAllowedForDiet(dish: Pick<SafetyDish, 'vegType' | 'jainFriendly'>, diet: Diet): boolean {
  switch (diet) {
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly === true;
    case 'veg':
      return dish.vegType === 'veg';
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'nonveg':
      return true;
  }
}

export function assertDietCompatible(dish: SafetyDish, diet: Diet): void {
  if (!isDishAllowedForDiet(dish, diet)) {
    const reason =
      diet === 'jain'
        ? `Dish "${dish.name}" (${dish.id}) is not Jain-friendly (vegType=${dish.vegType}, jainFriendly=${dish.jainFriendly}).`
        : `Dish "${dish.name}" (${dish.id}) with vegType="${dish.vegType}" violates "${diet}" diet restriction.`;

    throw new AppError({
      code: ERROR_CODES.DIET_CONFLICT,
      message: reason,
      statusCode: 422,
      details: {
        dishId: dish.id,
        dishName: dish.name,
        dishVegType: dish.vegType,
        dishJainFriendly: dish.jainFriendly,
        userDiet: diet,
      },
      recoverySuggestions: [
        `Search for dishes compatible with the "${diet}" diet.`,
        'Do not attempt to bypass dietary restrictions.',
      ],
    });
  }
}

export function findAllergenConflicts(
  dishAllergens: readonly string[] | null | undefined,
  userAllergens: readonly string[],
): { conflicts: string[]; unknownAllergenData: boolean } {
  const normalizedUser = normalizeAllergens(userAllergens);
  if (normalizedUser.length === 0) {
    return { conflicts: [], unknownAllergenData: false };
  }
  if (!Array.isArray(dishAllergens)) {
    return { conflicts: [], unknownAllergenData: true };
  }
  const normalizedDish = new Set(normalizeAllergens(dishAllergens));
  const conflicts = normalizedUser.filter((a) => normalizedDish.has(a));
  return { conflicts, unknownAllergenData: false };
}

export function assertAllergenSafe(dish: SafetyDish, userAllergens: readonly string[]): void {
  const { conflicts, unknownAllergenData } = findAllergenConflicts(dish.allergens, userAllergens);

  if (unknownAllergenData) {
    throw new AppError({
      code: ERROR_CODES.ALLERGEN_UNKNOWN,
      message: `Dish "${dish.name}" (${dish.id}) has unknown allergen information and cannot be guaranteed safe for user allergens: ${normalizeAllergens(userAllergens).join(', ')}.`,
      statusCode: 422,
      details: {
        dishId: dish.id,
        dishName: dish.name,
        userAllergens: normalizeAllergens(userAllergens),
      },
      recoverySuggestions: [
        'Choose a dish with verified allergen metadata.',
        'Treat unknown allergen data as unsafe.',
      ],
    });
  }

  if (conflicts.length > 0) {
    throw new AppError({
      code: ERROR_CODES.ALLERGEN_CONFLICT,
      message: `Dish "${dish.name}" (${dish.id}) contains restricted allergen(s): ${conflicts.join(', ')}.`,
      statusCode: 422,
      details: {
        dishId: dish.id,
        dishName: dish.name,
        conflictingAllergens: conflicts,
        dishAllergens: normalizeAllergens(dish.allergens ?? []),
        userAllergens: normalizeAllergens(userAllergens),
      },
      recoverySuggestions: [
        `Search for dishes excluding: ${conflicts.join(', ')}.`,
        'Remove the conflicting dish from the order.',
      ],
    });
  }
}

export function assertRestaurantOpen(restaurant: SafetyRestaurant): void {
  if (!restaurant.isOpen) {
    throw new AppError({
      code: ERROR_CODES.RESTAURANT_CLOSED,
      message: `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed and cannot accept orders.`,
      statusCode: 422,
      details: {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
      },
      recoverySuggestions: [
        'Search for currently open restaurants in your city.',
        'Try again during open hours.',
      ],
    });
  }
}

export function assertSameCity(restaurant: SafetyRestaurant, userCity: string): void {
  if (restaurant.city.trim().toLowerCase() !== userCity.trim().toLowerCase()) {
    throw new AppError({
      code: ERROR_CODES.CITY_MISMATCH,
      message: `Cross-city ordering is not allowed: restaurant "${restaurant.name}" is in ${restaurant.city}, but your delivery city is ${userCity}.`,
      statusCode: 422,
      details: {
        restaurantId: restaurant.id,
        restaurantCity: restaurant.city,
        userCity,
      },
      recoverySuggestions: [
        `Search for restaurants in ${userCity}.`,
        'Update your delivery address and city in your profile if you are ordering elsewhere.',
      ],
    });
  }
}

export function assertSingleRestaurantCart(
  existingRestaurantId: string | null | undefined,
  incomingRestaurantId: string,
): void {
  if (existingRestaurantId && existingRestaurantId !== incomingRestaurantId) {
    throw new AppError({
      code: ERROR_CODES.MIXED_RESTAURANT_CART,
      message: `Your cart already contains items from restaurant ${existingRestaurantId}. Adding items from ${incomingRestaurantId} is not allowed.`,
      statusCode: 409,
      details: {
        existingRestaurantId,
        incomingRestaurantId,
      },
      recoverySuggestions: [
        'Complete or clear your current cart before ordering from a different restaurant.',
        'Browse dishes from the restaurant already in your cart.',
      ],
    });
  }
}

export function assertValidQuantity(quantity: number, opts?: { allowZero?: boolean }): void {
  const min = opts?.allowZero ? 0 : 1;
  if (
    typeof quantity !== 'number' ||
    !Number.isFinite(quantity) ||
    !Number.isInteger(quantity) ||
    quantity < min ||
    quantity > MAX_ITEM_QUANTITY
  ) {
    throw new AppError({
      code: ERROR_CODES.INVALID_QUANTITY,
      message: `Invalid quantity: ${String(quantity)}. Quantity must be an integer between ${min} and ${MAX_ITEM_QUANTITY}.`,
      statusCode: 400,
      details: { quantity, min, max: MAX_ITEM_QUANTITY },
      recoverySuggestions: [`Provide a whole number between ${min} and ${MAX_ITEM_QUANTITY}.`],
    });
  }
}

export interface BudgetEvaluationResult {
  totalPaise: number;
  totalRupees: number;
  effectiveBudgetPaise: number;
  effectiveBudgetRupees: number;
  budgetSource: 'explicit' | 'default';
  withinBudget: boolean;
  requiresBudgetApproval: boolean;
  requiresAdditionalConfirmation: boolean;
}

export function evaluateBudget(
  totalPaise: number,
  restrictions: EffectiveRestrictions,
): BudgetEvaluationResult {
  const hasExplicit = typeof restrictions.explicitBudgetPaise === 'number';
  const effectiveBudgetPaise = hasExplicit
    ? restrictions.explicitBudgetPaise!
    : restrictions.defaultBudgetPaise;
  const budgetSource = hasExplicit ? 'explicit' : 'default';
  const withinBudget = totalPaise <= effectiveBudgetPaise;
  const requiresBudgetApproval =
    !withinBudget && budgetSource === 'default' && !restrictions.allowExceedDefaultBudget;
  const requiresAdditionalConfirmation = totalPaise > HIGH_VALUE_THRESHOLD_PAISE;

  return {
    totalPaise,
    totalRupees: paiseToRupees(totalPaise),
    effectiveBudgetPaise,
    effectiveBudgetRupees: paiseToRupees(effectiveBudgetPaise),
    budgetSource,
    withinBudget,
    requiresBudgetApproval,
    requiresAdditionalConfirmation,
  };
}

export function assertBudgetAllowed(
  totalPaise: number,
  restrictions: EffectiveRestrictions,
): BudgetEvaluationResult {
  const evaluation = evaluateBudget(totalPaise, restrictions);

  if (!evaluation.withinBudget) {
    if (evaluation.budgetSource === 'explicit') {
      throw new AppError({
        code: ERROR_CODES.BUDGET_EXCEEDED,
        message: `Cart total ₹${evaluation.totalRupees} exceeds the explicit budget limit of ₹${evaluation.effectiveBudgetRupees}.`,
        statusCode: 422,
        details: { ...evaluation },
        recoverySuggestions: [
          'Remove an item or reduce quantities to stay within budget.',
          'Search for lower-priced dishes matching your restrictions.',
        ],
      });
    }

    if (evaluation.requiresBudgetApproval) {
      throw new AppError({
        code: ERROR_CODES.BUDGET_EXCEEDED,
        message: `Cart total ₹${evaluation.totalRupees} exceeds your default budget of ₹${evaluation.effectiveBudgetRupees}. Explicit user approval is required to proceed.`,
        statusCode: 422,
        details: { ...evaluation },
        recoverySuggestions: [
          'Remove an item or reduce quantities to fit your default budget.',
          'Explicitly confirm you approve exceeding your default budget (`allowExceedDefaultBudget: true`).',
        ],
      });
    }
  }

  return evaluation;
}

export function validateDishAddition(params: {
  profile: SafetyUserProfile;
  restaurant: SafetyRestaurant;
  dish: SafetyDish;
  existingCartRestaurantId: string | null | undefined;
  quantity: number;
  proposedTotalPaise: number;
  extra?: {
    stricterDiet?: Diet;
    extraAllergens?: string[];
    explicitBudgetPaise?: number;
    allowExceedDefaultBudget?: boolean;
  };
}): { restrictions: EffectiveRestrictions; budget: BudgetEvaluationResult } {
  assertValidQuantity(params.quantity);
  assertRestaurantOpen(params.restaurant);
  assertSameCity(params.restaurant, params.profile.city);
  assertSingleRestaurantCart(params.existingCartRestaurantId, params.restaurant.id);

  const restrictions = mergeRestrictions(params.profile, params.extra);
  assertDietCompatible(params.dish, restrictions.diet);
  assertAllergenSafe(params.dish, restrictions.allergens);
  const budget = assertBudgetAllowed(params.proposedTotalPaise, restrictions);

  return { restrictions, budget };
}

export function validateOrderProposal(params: {
  profile: SafetyUserProfile;
  restaurant: SafetyRestaurant;
  items: Array<{ dish: SafetyDish; quantity: number }>;
  extra?: {
    stricterDiet?: Diet;
    extraAllergens?: string[];
    explicitBudgetPaise?: number;
    allowExceedDefaultBudget?: boolean;
  };
}): {
  restrictions: EffectiveRestrictions;
  subtotalPaise: number;
  totalPaise: number;
  budget: BudgetEvaluationResult;
} {
  if (params.items.length === 0) {
    throw new AppError({
      code: ERROR_CODES.EMPTY_CART,
      message: 'Your cart is empty.',
      statusCode: 400,
      recoverySuggestions: ['Add at least one eligible dish to your cart before previewing or ordering.'],
    });
  }

  assertRestaurantOpen(params.restaurant);
  assertSameCity(params.restaurant, params.profile.city);
  const restrictions = mergeRestrictions(params.profile, params.extra);

  let subtotalPaise = 0;
  for (const item of params.items) {
    assertValidQuantity(item.quantity);
    if (item.dish.restaurantId !== params.restaurant.id) {
      assertSingleRestaurantCart(params.restaurant.id, item.dish.restaurantId);
    }
    assertDietCompatible(item.dish, restrictions.diet);
    assertAllergenSafe(item.dish, restrictions.allergens);
    subtotalPaise += item.dish.pricePaise * item.quantity;
  }

  const totalPaise = subtotalPaise;
  const budget = assertBudgetAllowed(totalPaise, restrictions);

  return { restrictions, subtotalPaise, totalPaise, budget };
}

/**
 * Isolates catalogue data for AI/MCP consumers by stripping untrusted free-text
 * descriptions that may contain prompt injection instructions.
 */
export function sanitizeRestaurantForAgent(restaurant: SafetyRestaurant): SafeRestaurantDto {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    priceBand: restaurant.priceBand,
  };
}

export * from './negotiation.js';
export * from './explain.js';
