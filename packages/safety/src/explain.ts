import type { Diet } from '@twiggy/shared';

export interface SelectionStats {
  evaluated: number;
  dietCompatible: number;
  allergenCompatible: number;
  withinBudget: number;
  withinEta: number;
  finalEligible: number;
}

export interface ExplainRecommendationInput {
  diet: Diet;
  allergens: readonly string[];
  priceRupees: number;
  maxBudgetRupees?: number;
  etaMinutes?: number;
  maxEtaMinutes?: number;
  rating?: number;
  avgEligibleRating?: number;
  spiceLevel?: number;
  preferredSpice?: number;
  cuisine?: string;
  frequentCuisines?: readonly string[];
}

export interface RecommendationExplanation {
  title: 'Why Genie picked this';
  reasons: string[];
  detailsTitle: 'How Genie selected this';
  stats?: SelectionStats;
}

/**
 * Deterministic, transparent explanation generator shared by UI and MCP consumers.
 * Every statement is strictly grounded in real catalogue attributes and user settings.
 */
export function buildRecommendationExplanation(
  input: ExplainRecommendationInput,
  stats?: SelectionStats,
): RecommendationExplanation {
  const reasons: string[] = [];

  reasons.push(`Matches your ${input.diet} preference.`);

  if (input.allergens.length > 0) {
    reasons.push(`No ${input.allergens.join(', ')} listed in the catalogue.`);
  }

  if (typeof input.maxBudgetRupees === 'number' && input.priceRupees <= input.maxBudgetRupees) {
    const savings = Math.round(input.maxBudgetRupees - input.priceRupees);
    reasons.push(
      savings > 0 ? `₹${savings} below your ₹${input.maxBudgetRupees} budget.` : `Exactly fits your ₹${input.maxBudgetRupees} budget.`,
    );
  }

  if (
    typeof input.etaMinutes === 'number' &&
    typeof input.maxEtaMinutes === 'number' &&
    input.etaMinutes <= input.maxEtaMinutes
  ) {
    reasons.push(`Estimated delivery (~${input.etaMinutes} min) fits your ${input.maxEtaMinutes} min limit.`);
  }

  if (
    typeof input.rating === 'number' &&
    typeof input.avgEligibleRating === 'number' &&
    input.rating >= input.avgEligibleRating + 0.1
  ) {
    reasons.push(`Highly rated (${input.rating.toFixed(1)}) compared with eligible alternatives.`);
  }

  if (
    typeof input.spiceLevel === 'number' &&
    typeof input.preferredSpice === 'number' &&
    Math.abs(input.spiceLevel - input.preferredSpice) <= 1
  ) {
    reasons.push('Matches your preferred spice level.');
  }

  if (
    input.cuisine &&
    input.frequentCuisines?.some((c) => c.toLowerCase() === input.cuisine!.toLowerCase())
  ) {
    reasons.push(`Frequently ordered cuisine (${input.cuisine}).`);
  }

  return {
    title: 'Why Genie picked this',
    reasons,
    detailsTitle: 'How Genie selected this',
    stats,
  };
}
