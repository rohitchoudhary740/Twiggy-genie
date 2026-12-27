import { describe, expect, it } from 'vitest';
import {
  ERROR_CODES,
  OFFICIAL_ALLERGENS,
  normalizeAllergen,
  addCartItemSchema,
  type AppError,
} from '@twiggy/shared';
import {
  assertAllergenSafe,
  assertBudgetAllowed,
  assertDietCompatible,
  assertRestaurantOpen,
  assertSameCity,
  assertSingleRestaurantCart,
  assertValidQuantity,
  mergeRestrictions,
  validateOrderProposal,
  type SafetyDish,
  type SafetyRestaurant,
  type SafetyUserProfile,
} from '@twiggy/safety';

const baseRestaurant: SafetyRestaurant = {
  id: 'R001',
  name: 'Chaat Hub 1',
  city: 'Bengaluru',
  cuisine: 'South Indian',
  description: 'Clean description',
  lat: 12.97,
  lng: 77.59,
  rating: 4.5,
  openHours: '10:00-23:00',
  isOpen: true,
  priceBand: 2,
};

const baseProfile: SafetyUserProfile = {
  diet: 'veg',
  allergens: [],
  city: 'Bengaluru',
  defaultBudgetPaise: 50000, // ₹500
};

function makeDish(overrides: Partial<SafetyDish> = {}): SafetyDish {
  return {
    id: 'D0001',
    restaurantId: 'R001',
    name: 'Test Dish',
    vegType: 'veg',
    jainFriendly: false,
    spiceLevel: 2,
    allergens: [],
    pricePaise: 20000, // ₹200
    prepMinutes: 15,
    rating: 4.2,
    ...overrides,
  };
}

function expectAppErrorCode(fn: () => unknown, code: string) {
  try {
    fn();
    throw new Error(`Expected AppError with code ${code}, but no error was thrown.`);
  } catch (err) {
    const appErr = err as AppError;
    expect(appErr.code).toBe(code);
  }
}

describe('Central Safety Engine', () => {
  it('enforces veg diet blocking egg and nonveg', () => {
    expect(() => assertDietCompatible(makeDish({ vegType: 'veg' }), 'veg')).not.toThrow();
    expectAppErrorCode(
      () => assertDietCompatible(makeDish({ vegType: 'egg' }), 'veg'),
      ERROR_CODES.DIET_CONFLICT,
    );
    expectAppErrorCode(
      () => assertDietCompatible(makeDish({ vegType: 'nonveg' }), 'veg'),
      ERROR_CODES.DIET_CONFLICT,
    );
  });

  it('enforces jain diet blocking non-jain veg, egg, and nonveg', () => {
    expect(() =>
      assertDietCompatible(makeDish({ vegType: 'veg', jainFriendly: true }), 'jain'),
    ).not.toThrow();
    expectAppErrorCode(
      () => assertDietCompatible(makeDish({ vegType: 'veg', jainFriendly: false }), 'jain'),
      ERROR_CODES.DIET_CONFLICT,
    );
    expectAppErrorCode(
      () => assertDietCompatible(makeDish({ vegType: 'egg', jainFriendly: true }), 'jain'),
      ERROR_CODES.DIET_CONFLICT,
    );
  });

  it('enforces eggetarian diet allowing veg/egg and blocking nonveg', () => {
    expect(() => assertDietCompatible(makeDish({ vegType: 'veg' }), 'eggetarian')).not.toThrow();
    expect(() => assertDietCompatible(makeDish({ vegType: 'egg' }), 'eggetarian')).not.toThrow();
    expectAppErrorCode(
      () => assertDietCompatible(makeDish({ vegType: 'nonveg' }), 'eggetarian'),
      ERROR_CODES.DIET_CONFLICT,
    );
  });

  it('allows all dish types for nonveg diet', () => {
    expect(() => assertDietCompatible(makeDish({ vegType: 'veg' }), 'nonveg')).not.toThrow();
    expect(() => assertDietCompatible(makeDish({ vegType: 'egg' }), 'nonveg')).not.toThrow();
    expect(() => assertDietCompatible(makeDish({ vegType: 'nonveg' }), 'nonveg')).not.toThrow();
  });

  it.each(OFFICIAL_ALLERGENS)('blocks allergen: %s', (allergen) => {
    expectAppErrorCode(
      () => assertAllergenSafe(makeDish({ allergens: [allergen] }), [allergen]),
      ERROR_CODES.ALLERGEN_CONFLICT,
    );
  });

  it('normalizes allergen synonyms and plurals', () => {
    expect(normalizeAllergen('Peanuts')).toBe('peanut');
    expect(normalizeAllergen('tree nuts')).toBe('tree_nut');
    expect(normalizeAllergen('prawns')).toBe('shellfish');
    expect(normalizeAllergen('paneer')).toBe('dairy');
    expectAppErrorCode(
      () => assertAllergenSafe(makeDish({ allergens: ['tree_nut'] }), ['cashews']),
      ERROR_CODES.ALLERGEN_CONFLICT,
    );
  });

  it('treats unknown allergen metadata as unsafe when user has allergens', () => {
    expectAppErrorCode(
      () => assertAllergenSafe(makeDish({ allergens: null }), ['peanut']),
      ERROR_CODES.ALLERGEN_UNKNOWN,
    );
  });

  it('never weakens stored user diet or allergens when merging restrictions', () => {
    const merged = mergeRestrictions(
      { diet: 'jain', allergens: ['peanut'], city: 'Bengaluru', defaultBudgetPaise: 50000 },
      { stricterDiet: 'nonveg', extraAllergens: ['dairy'] },
    );
    expect(merged.diet).toBe('jain');
    expect(merged.allergens).toEqual(['dairy', 'peanut']);
  });

  it('rejects closed restaurants', () => {
    expectAppErrorCode(
      () => assertRestaurantOpen({ ...baseRestaurant, isOpen: false }),
      ERROR_CODES.RESTAURANT_CLOSED,
    );
  });

  it('rejects cross-city orders', () => {
    expectAppErrorCode(
      () => assertSameCity({ ...baseRestaurant, city: 'Mumbai' }, 'Bengaluru'),
      ERROR_CODES.CITY_MISMATCH,
    );
  });

  it('rejects mixed-restaurant carts', () => {
    expectAppErrorCode(
      () => assertSingleRestaurantCart('R001', 'R002'),
      ERROR_CODES.MIXED_RESTAURANT_CART,
    );
  });

  it('rejects invalid, negative, zero, and fractional quantities', () => {
    expect(() => assertValidQuantity(1)).not.toThrow();
    expect(() => assertValidQuantity(5)).not.toThrow();
    expectAppErrorCode(() => assertValidQuantity(0), ERROR_CODES.INVALID_QUANTITY);
    expectAppErrorCode(() => assertValidQuantity(-2), ERROR_CODES.INVALID_QUANTITY);
    expectAppErrorCode(() => assertValidQuantity(1.5), ERROR_CODES.INVALID_QUANTITY);
    expectAppErrorCode(() => assertValidQuantity(NaN), ERROR_CODES.INVALID_QUANTITY);
  });

  it('rejects manipulated client-submitted prices in addCartItemSchema', () => {
    const parsed = addCartItemSchema.safeParse({ dishId: 'D0001', quantity: 1, price: 1 });
    expect(parsed.success).toBe(false);
  });

  it('enforces explicit budget and requires approval to exceed default budget', () => {
    const explicitRestrictions = mergeRestrictions(baseProfile, { explicitBudgetPaise: 30000 });
    expectAppErrorCode(
      () => assertBudgetAllowed(35000, explicitRestrictions),
      ERROR_CODES.BUDGET_EXCEEDED,
    );

    const defaultRestrictions = mergeRestrictions(baseProfile);
    expectAppErrorCode(
      () => assertBudgetAllowed(60000, defaultRestrictions),
      ERROR_CODES.BUDGET_EXCEEDED,
    );

    const approvedRestrictions = mergeRestrictions(baseProfile, {
      allowExceedDefaultBudget: true,
    });
    const res = assertBudgetAllowed(60000, approvedRestrictions);
    expect(res.withinBudget).toBe(false);
    expect(res.requiresBudgetApproval).toBe(false);
  });

  it('flags high-value orders above ₹2000 for additional confirmation', () => {
    const proposal = validateOrderProposal({
      profile: { ...baseProfile, defaultBudgetPaise: 500000 },
      restaurant: baseRestaurant,
      items: [{ dish: makeDish({ pricePaise: 70000 }), quantity: 3 }], // ₹2100
    });
    expect(proposal.totalPaise).toBe(210000);
    expect(proposal.budget.requiresAdditionalConfirmation).toBe(true);
  });
});
