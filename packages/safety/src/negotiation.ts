import { paiseToRupees, type Diet } from '@twiggy/shared';
import { findAllergenConflicts, isDishAllowedForDiet, type SafetyDish } from './index.js';

export interface NegotiationCandidate {
  dish: SafetyDish;
  restaurantName: string;
  cuisine: string;
  etaMinutes: number;
  isOpen: boolean;
}

export interface NegotiationConstraints {
  diet: Diet;
  allergens: string[];
  maxBudgetPaise?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  preferredCuisine?: string;
}

export interface NegotiatedAlternative {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  priceRupees: number;
  etaMinutes: number;
  budgetOverrunRupees: number;
  etaOverrunMinutes: number;
  spiceDifference: number;
  cuisineMismatch: boolean;
  compromiseSummary: string;
  compromiseAction: string;
  score: number;
}

export interface ConstraintNegotiationResult {
  exactMatchCount: number;
  hardFilteredCount: number;
  alternatives: NegotiatedAlternative[];
  explanation: string;
}

/**
 * Deterministic Constraint Negotiation Engine.
 * When zero dishes satisfy all constraints, calculates the nearest feasible alternatives
 * by computing exact budgetOverrun, etaOverrun, spiceDifference, and cuisineMismatch.
 *
 * SAFETY INVARIANT:
 * Never relaxes diet, allergens, or restaurant open status under any circumstance.
 */
export function negotiateConstraints(
  candidates: readonly NegotiationCandidate[],
  constraints: NegotiationConstraints,
  limit = 3,
): ConstraintNegotiationResult {
  const safeCandidates = candidates.filter((c) => {
    if (!c.isOpen) return false;
    if (!isDishAllowedForDiet(c.dish, constraints.diet)) return false;
    const { conflicts, unknownAllergenData } = findAllergenConflicts(
      c.dish.allergens,
      constraints.allergens,
    );
    if (unknownAllergenData || conflicts.length > 0) return false;
    return true;
  });

  const scored: NegotiatedAlternative[] = [];
  let exactMatchCount = 0;

  for (const c of safeCandidates) {
    const budgetOverrunPaise =
      typeof constraints.maxBudgetPaise === 'number'
        ? Math.max(0, c.dish.pricePaise - constraints.maxBudgetPaise)
        : 0;
    const budgetOverrunRupees = paiseToRupees(budgetOverrunPaise);

    const etaOverrunMinutes =
      typeof constraints.maxEtaMinutes === 'number'
        ? Math.max(0, c.etaMinutes - constraints.maxEtaMinutes)
        : 0;

    let spiceDifference = 0;
    if (typeof constraints.minSpice === 'number' && c.dish.spiceLevel < constraints.minSpice) {
      spiceDifference = constraints.minSpice - c.dish.spiceLevel;
    } else if (
      typeof constraints.maxSpice === 'number' &&
      c.dish.spiceLevel > constraints.maxSpice
    ) {
      spiceDifference = c.dish.spiceLevel - constraints.maxSpice;
    }

    const cuisineMismatch = Boolean(
      constraints.preferredCuisine &&
        c.cuisine.toLowerCase() !== constraints.preferredCuisine.toLowerCase(),
    );

    if (
      budgetOverrunPaise === 0 &&
      etaOverrunMinutes === 0 &&
      spiceDifference === 0 &&
      !cuisineMismatch
    ) {
      exactMatchCount++;
    }

    const reasons: string[] = [];
    const actions: string[] = [];
    if (budgetOverrunRupees > 0) {
      reasons.push(`₹${budgetOverrunRupees} above budget`);
      actions.push(`Increase budget by ₹${budgetOverrunRupees}`);
    }
    if (etaOverrunMinutes > 0) {
      reasons.push(`${etaOverrunMinutes} min longer ETA`);
      actions.push(`Allow ${etaOverrunMinutes} more minutes`);
    }
    if (spiceDifference > 0) {
      reasons.push(`spice differs by ${spiceDifference}`);
      actions.push('Relax spice preference');
    }
    if (cuisineMismatch) {
      reasons.push(`${c.cuisine} instead of ${constraints.preferredCuisine}`);
      actions.push(`Try ${c.cuisine}`);
    }

    // Lower score = smaller compromise required
    const score =
      budgetOverrunRupees * 1.5 +
      etaOverrunMinutes * 2.0 +
      spiceDifference * 15 +
      (cuisineMismatch ? 40 : 0) -
      c.dish.rating * 2;

    scored.push({
      dishId: c.dish.id,
      dishName: c.dish.name,
      restaurantId: c.dish.restaurantId,
      restaurantName: c.restaurantName,
      cuisine: c.cuisine,
      priceRupees: paiseToRupees(c.dish.pricePaise),
      etaMinutes: c.etaMinutes,
      budgetOverrunRupees,
      etaOverrunMinutes,
      spiceDifference,
      cuisineMismatch,
      compromiseSummary: reasons.length > 0 ? reasons.join(', ') : 'Matches all constraints',
      compromiseAction: actions[0] ?? 'Select exact match',
      score: Number(score.toFixed(2)),
    });
  }

  scored.sort((a, b) => a.score - b.score || a.priceRupees - b.priceRupees || a.dishId.localeCompare(b.dishId));
  const alternatives = scored.slice(0, limit);

  let explanation: string;
  if (safeCandidates.length === 0) {
    explanation = `No safe open dishes match your ${constraints.diet} diet and allergen restrictions.`;
  } else if (exactMatchCount > 0) {
    explanation = `Found ${exactMatchCount} exact safe match${exactMatchCount === 1 ? '' : 'es'} meeting all your constraints.`;
  } else {
    const top = alternatives[0];
    explanation = `No exact match met every limit. Nearest safe option requires: ${top.compromiseSummary}.`;
  }

  return {
    exactMatchCount,
    hardFilteredCount: safeCandidates.length,
    alternatives,
    explanation,
  };
}
