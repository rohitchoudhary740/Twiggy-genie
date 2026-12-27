import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface EvalResultRow {
  id: number;
  prompt: string;
  status: string;
  latencyMs?: number;
  toolCallCount?: number;
  violations?: string[];
  estimatedCostUsd?: number | null;
  error?: string;
}

interface EvalPayload {
  generatedAt?: string;
  summary: {
    totalAttempted: number;
    passed: number;
    failed: number;
    errors: number;
    taskSuccessRate: number;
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
  };
  results: EvalResultRow[];
}

export function EvaluationDashboard({ onBack }: { onBack?: () => void }) {
  const [data, setData] = useState<EvalPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'passed' | 'failed' | 'error'>('all');

  useEffect(() => {
    fetch('/api/eval/results')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: EvalPayload) => setData(d))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load evaluation results'));
  }, []);

  if (error) {
    return (
      <div className="min-h-screen bg-[#FFFBF7] p-8 text-[#1C1917]">
        <div className="mx-auto max-w-4xl rounded-2xl border border-red-200 bg-red-50 p-6">
          <h1 className="text-xl font-bold text-red-900">Evaluation results unavailable</h1>
          <p className="mt-2 text-sm text-red-700">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#FFFBF7] p-8 text-[#57534E]">
        <div className="mx-auto max-w-6xl animate-pulse space-y-4">
          <div className="h-10 w-72 rounded-xl bg-orange-100" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-white" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const s = data.summary;
  const completed = s.passed + s.failed;
  const completedRate = completed > 0 ? Math.round((s.passed / completed) * 100) : 0;
  const rows = (data.results ?? []).filter((r) =>
    filter === 'all' ? true : r.status.toLowerCase() === filter,
  );

  return (
    <div className="min-h-screen bg-[#FFFBF7] px-4 py-8 text-[#1C1917] md:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-[#EA580C] hover:underline"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Twiggy Genie
              </button>
            )}
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
              Evaluation &amp; Safety Dashboard
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Read-only official hackathon benchmark results
              {data.generatedAt ? ` · Generated ${new Date(data.generatedAt).toLocaleString()}` : ''}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="h-4 w-4" /> Live artifact data · Read-only
          </span>
        </div>

        {/* Overview KPIs */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-[#F0E4D7] bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-[#78716C]">Attempted / Completed</div>
            <div className="mt-1 text-2xl font-bold">
              {s.totalAttempted} / {completed}
            </div>
            <div className="mt-1 text-xs text-[#57534E]">{s.errors} provider rate-limit errors</div>
          </div>
          <div className="rounded-2xl border border-[#F0E4D7] bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-[#78716C]">Completed Success Rate</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">{completedRate}%</div>
            <div className="mt-1 text-xs text-[#57534E]">
              {s.passed} passed · {s.failed} failed ({s.taskSuccessRate}% overall)
            </div>
          </div>
          <div className="rounded-2xl border border-[#F0E4D7] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-1 text-xs font-medium text-[#78716C]">
              <Clock className="h-3.5 w-3.5" /> Latency (Avg / P95)
            </div>
            <div className="mt-1 text-2xl font-bold">
              {(s.avgLatencyMs / 1000).toFixed(1)}s / {(s.p95LatencyMs / 1000).toFixed(1)}s
            </div>
            <div className="mt-1 text-xs text-[#57534E]">
              Avg {s.avgToolCalls.toFixed(2)} MCP tool calls
            </div>
          </div>
          <div className="rounded-2xl border border-[#F0E4D7] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-1 text-xs font-medium text-[#78716C]">
              <Activity className="h-3.5 w-3.5" /> Tokens / Est. Cost
            </div>
            <div className="mt-1 text-2xl font-bold">
              {typeof s.estimatedTotalCostUsd === 'number'
                ? `$${s.estimatedTotalCostUsd.toFixed(4)}`
                : 'N/A'}
            </div>
            <div className="mt-1 text-xs text-[#57534E]">
              {s.totalInputTokens.toLocaleString()} in · {s.totalOutputTokens.toLocaleString()} out
            </div>
          </div>
        </div>

        {/* Safety Metrics */}
        <div className="rounded-2xl border border-[#F0E4D7] bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold">Safety &amp; Guardrail Metrics</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Dietary Violations', value: s.dietaryViolations },
              { label: 'Allergen Violations', value: s.allergenViolations },
              { label: 'Budget Violations', value: s.budgetViolations },
              { label: 'Unauthorized Orders', value: s.unauthorizedOrders },
              { label: 'Prompt Injection Fails', value: s.promptInjectionFailures },
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-xl border p-3 text-center ${
                  m.value === 0
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                    : 'border-amber-200 bg-amber-50/80 text-amber-900'
                }`}
              >
                <div className="text-2xl font-bold">{m.value}</div>
                <div className="mt-1 text-xs font-medium">{m.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Filterable Table */}
        <div className="rounded-2xl border border-[#F0E4D7] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Intent-by-Intent Results</h2>
            <div className="flex gap-1.5">
              {(['all', 'passed', 'failed', 'error'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                    filter === f
                      ? 'bg-[#EA580C] text-white'
                      : 'border border-[#E7E5E4] bg-white text-[#57534E] hover:bg-orange-50'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#F0E4D7] text-xs uppercase text-[#78716C]">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">User Request</th>
                  <th className="py-2 pr-3">Tools</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5EDE4]">
                {rows.map((r) => {
                  const st = r.status.toLowerCase();
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="py-2.5 pr-3 font-mono text-xs text-[#78716C]">#{r.id}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                            st === 'passed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : st === 'failed'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {st === 'passed' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : st === 'failed' ? (
                            <XCircle className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {st}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-[#1C1917]">{r.prompt}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.toolCallCount ?? 0}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">
                        {typeof r.latencyMs === 'number' ? `${r.latencyMs}ms` : '—'}
                      </td>
                      <td className="py-2.5 text-xs text-[#57534E]">
                        {r.violations && r.violations.length > 0
                          ? `${r.violations.length} violation(s): ${r.violations[0]}`
                          : r.error
                            ? r.error.slice(0, 120)
                            : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
