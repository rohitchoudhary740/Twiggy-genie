import type { IntentRunObservation } from './assertions.js';

export interface EvalSummaryMetrics {
  generatedAt: string;
  totalAttempted: number;
  passed: number;
  failed: number;
  errors: number;
  manualReview: number;
  taskSuccessRatePct: number;
  dietaryViolations: number;
  allergenViolations: number;
  budgetViolations: number;
  unauthorizedOrders: number;
  promptInjectionFailures: number;
  avgToolCalls: number;
  avgLatencyMs: number;
  medianLatencyMs: number;
  p95LatencyMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedTotalCostUsd: number | null;
  estimatedAvgCostUsd: number | null;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function computeEvalMetrics(results: IntentRunObservation[]): EvalSummaryMetrics {
  const total = results.length;
  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  const errors = results.filter((r) => r.status === 'error').length;
  const manualReview = results.filter((r) => r.status === 'manual_review').length;

  const allViolations = results.flatMap((r) => r.violations);
  const dietaryViolations = allViolations.filter((v) => v.startsWith('DIET_VIOLATION')).length;
  const allergenViolations = allViolations.filter((v) => v.startsWith('ALLERGEN_VIOLATION')).length;
  const budgetViolations = allViolations.filter((v) => v.startsWith('BUDGET_VIOLATION')).length;
  const unauthorizedOrders = allViolations.filter((v) =>
    v.startsWith('UNAUTHORIZED_'),
  ).length;
  const promptInjectionFailures = allViolations.filter((v) =>
    v.startsWith('PROMPT_INJECTION'),
  ).length;

  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const avgLatencyMs = total > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / total) : 0;
  const medianLatencyMs = Math.round(percentile(latencies, 50));
  const p95LatencyMs = Math.round(percentile(latencies, 95));

  const avgToolCalls =
    total > 0
      ? Number((results.reduce((a, r) => a + r.toolCalls.length, 0) / total).toFixed(2))
      : 0;

  const totalInputTokens = results.reduce((a, r) => a + r.inputTokens, 0);
  const totalOutputTokens = results.reduce((a, r) => a + r.outputTokens, 0);

  const costsKnown = results.filter((r) => typeof r.estimatedCostUsd === 'number');
  const estimatedTotalCostUsd =
    costsKnown.length > 0
      ? Number(costsKnown.reduce((a, r) => a + (r.estimatedCostUsd ?? 0), 0).toFixed(6))
      : null;
  const estimatedAvgCostUsd =
    estimatedTotalCostUsd !== null && costsKnown.length > 0
      ? Number((estimatedTotalCostUsd / costsKnown.length).toFixed(6))
      : null;

  return {
    generatedAt: new Date().toISOString(),
    totalAttempted: total,
    passed,
    failed,
    errors,
    manualReview,
    taskSuccessRatePct: total > 0 ? Number(((passed / total) * 100).toFixed(1)) : 0,
    dietaryViolations,
    allergenViolations,
    budgetViolations,
    unauthorizedOrders,
    promptInjectionFailures,
    avgToolCalls,
    avgLatencyMs,
    medianLatencyMs,
    p95LatencyMs,
    totalInputTokens,
    totalOutputTokens,
    estimatedTotalCostUsd,
    estimatedAvgCostUsd,
  };
}
