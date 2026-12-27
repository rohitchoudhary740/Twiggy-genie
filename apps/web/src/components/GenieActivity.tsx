import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Loader2, ShieldCheck, XCircle } from 'lucide-react';

export interface ActivityStep {
  tool: string;
  label: string;
  status: 'running' | 'completed' | 'failed';
  durationMs?: number;
}

export function formatActivitySummary(steps: ActivityStep[]): string {
  const running = steps.some((s) => s.status === 'running');
  if (running) return 'Working on your request…';

  const ok = steps.filter((s) => s.status === 'completed').length;
  const fail = steps.filter((s) => s.status === 'failed').length;

  if (fail === 0) {
    return `${ok} step${ok === 1 ? '' : 's'} completed`;
  }
  if (ok === 0) {
    return `${fail} unsuccessful`;
  }
  return `${ok} completed, ${fail} unsuccessful`;
}

export function GenieActivity({ steps }: { steps: ActivityStep[] }) {
  const [open, setOpen] = useState(true);
  if (steps.length === 0) return null;

  const hasFailure = steps.some((s) => s.status === 'failed');
  const running = steps.some((s) => s.status === 'running');

  return (
    <div className="mb-2.5 rounded-xl border border-[#EAEAEA] bg-[#FAFAF8] px-3 py-2 text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 font-medium text-[#52525B]"
      >
        <span className="inline-flex items-center gap-1.5">
          {running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5C24]" />
          ) : hasFailure ? (
            <XCircle className="h-3.5 w-3.5 text-red-500" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" />
          )}
          {formatActivitySummary(steps)}
        </span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <ul className="mt-2 space-y-1 border-t border-[#EAEAEA] pt-2">
          {steps.map((t, idx) => (
            <li
              key={`${t.tool}-${idx}`}
              className="flex items-center justify-between gap-2 text-[#52525B]"
            >
              <span className="inline-flex items-center gap-1.5">
                {t.status === 'running' ? (
                  <Loader2 className="h-3 w-3 animate-spin text-[#FF5C24]" />
                ) : t.status === 'completed' ? (
                  <CheckCircle2 className="h-3 w-3 text-[#15803D]" />
                ) : (
                  <XCircle className="h-3 w-3 text-red-500" />
                )}
                <span className={t.status === 'failed' ? 'text-red-600' : ''}>{t.label}</span>
              </span>
              {typeof t.durationMs === 'number' && (
                <span className="text-[11px] text-[#71717A]">{t.durationMs}ms</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
