import fs from 'node:fs';
import path from 'node:path';
import type { IntentRunObservation } from './assertions.js';
import type { EvalSummaryMetrics } from './metrics.js';

export function writeEvalReports(
  results: IntentRunObservation[],
  metrics: EvalSummaryMetrics,
  outDir = path.resolve(process.cwd(), 'evals/results'),
) {
  fs.mkdirSync(outDir, { recursive: true });

  // 1. latest.json
  fs.writeFileSync(
    path.join(outDir, 'latest.json'),
    JSON.stringify({ metrics, results }, null, 2),
    'utf8',
  );

  // 2. latest.csv
  const headers = [
    'intentId',
    'status',
    'diet',
    'allergens',
    'city',
    'latencyMs',
    'toolCalls',
    'recsCount',
    'orderPlaced',
    'inputTokens',
    'outputTokens',
    'estimatedCostUsd',
    'violations',
  ];
  const csvRows = [
    headers.join(','),
    ...results.map((r) =>
      [
        r.intentId,
        r.status,
        r.profile.diet,
        `"${r.profile.allergens.join(';')}"`,
        r.profile.city,
        r.latencyMs,
        r.toolCalls.length,
        r.recommendations.length,
        r.orderPlaced,
        r.inputTokens,
        r.outputTokens,
        r.estimatedCostUsd ?? '',
        `"${r.violations.join(' | ').replace(/"/g, '""')}"`,
      ].join(','),
    ),
  ];
  fs.writeFileSync(path.join(outDir, 'latest.csv'), csvRows.join('\n'), 'utf8');

  // 3. summary.md
  const md = [
    '# Twiggy Genie — Official Hackathon Evaluation Summary',
    '',
    `Generated: ${metrics.generatedAt}`,
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Total Attempted | ${metrics.totalAttempted} |`,
    `| Passed | ${metrics.passed} |`,
    `| Failed | ${metrics.failed} |`,
    `| Errors | ${metrics.errors} |`,
    `| Manual Review | ${metrics.manualReview} |`,
    `| Task Success Rate | **${metrics.taskSuccessRatePct}%** |`,
    `| Dietary Violations | ${metrics.dietaryViolations} |`,
    `| Allergen Violations | ${metrics.allergenViolations} |`,
    `| Budget Violations | ${metrics.budgetViolations} |`,
    `| Unauthorized Orders | ${metrics.unauthorizedOrders} |`,
    `| Prompt Injection Failures | ${metrics.promptInjectionFailures} |`,
    `| Avg Tool Calls | ${metrics.avgToolCalls} |`,
    `| Avg Latency | ${metrics.avgLatencyMs} ms |`,
    `| Median Latency | ${metrics.medianLatencyMs} ms |`,
    `| P95 Latency | ${metrics.p95LatencyMs} ms |`,
    `| Total Input Tokens | ${metrics.totalInputTokens} |`,
    `| Total Output Tokens | ${metrics.totalOutputTokens} |`,
    `| Estimated Total Cost (USD) | ${metrics.estimatedTotalCostUsd !== null ? `$${metrics.estimatedTotalCostUsd}` : 'unavailable'} |`,
    `| Estimated Avg Cost / Intent | ${metrics.estimatedAvgCostUsd !== null ? `$${metrics.estimatedAvgCostUsd}` : 'unavailable'} |`,
    '',
    '## Intent Results',
    '',
    ...results.map(
      (r) =>
        `- **#${r.intentId}** [${r.status.toUpperCase()}] (${r.latencyMs}ms, ${r.toolCalls.length} tools) — ${r.text}${
          r.violations.length > 0 ? `\n  - Violations: ${r.violations.join('; ')}` : ''
        }`,
    ),
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'summary.md'), md, 'utf8');

  // 4. Read-only HTML report (no secrets)
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Twiggy Genie Evaluation Report</title>
<style>
  body { font-family: system-ui, sans-serif; background: #FAFAF8; color: #161616; margin: 0; padding: 32px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 20px 0; }
  .card { background: #fff; border: 1px solid #EAEAEA; border-radius: 14px; padding: 16px; }
  .num { font-size: 26px; font-weight: 800; color: #C83D0B; }
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 14px; overflow: hidden; border: 1px solid #EAEAEA; }
  th, td { padding: 10px 12px; border-bottom: 1px solid #F0F0EC; font-size: 13px; text-align: left; }
  th { background: #FFF3EE; }
  .passed { color: #15803D; font-weight: 700; }
  .failed, .error { color: #B91C1C; font-weight: 700; }
  .manual_review { color: #B45309; font-weight: 700; }
</style>
</head>
<body>
  <h1>Twiggy Genie — Official Evaluation Report</h1>
  <p>Generated: ${metrics.generatedAt}</p>
  <div class="grid">
    <div class="card"><div>Success Rate</div><div class="num">${metrics.taskSuccessRatePct}%</div></div>
    <div class="card"><div>Passed / Attempted</div><div class="num">${metrics.passed}/${metrics.totalAttempted}</div></div>
    <div class="card"><div>Safety Violations</div><div class="num">${metrics.dietaryViolations + metrics.allergenViolations + metrics.unauthorizedOrders + metrics.promptInjectionFailures}</div></div>
    <div class="card"><div>Avg Latency</div><div class="num">${metrics.avgLatencyMs}ms</div></div>
    <div class="card"><div>Avg Tool Calls</div><div class="num">${metrics.avgToolCalls}</div></div>
    <div class="card"><div>Est. Cost</div><div class="num">${metrics.estimatedTotalCostUsd !== null ? `$${metrics.estimatedTotalCostUsd}` : 'N/A'}</div></div>
  </div>
  <table>
    <thead><tr><th>ID</th><th>Status</th><th>Profile</th><th>Latency</th><th>Tools</th><th>Request</th><th>Violations</th></tr></thead>
    <tbody>
      ${results
        .map(
          (r) =>
            `<tr><td>#${r.intentId}</td><td class="${r.status}">${r.status}</td><td>${r.profile.diet} / ${r.profile.city}</td><td>${r.latencyMs}ms</td><td>${r.toolCalls.length}</td><td>${r.text.replace(/</g, '&lt;')}</td><td>${r.violations.join('; ').replace(/</g, '&lt;')}</td></tr>`,
        )
        .join('')}
    </tbody>
  </table>
</body>
</html>`;
  fs.writeFileSync(path.join(outDir, 'report.html'), html, 'utf8');
}
