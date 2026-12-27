import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../apps/server/src/app.js';
import { evaluateIntentAssertions, type IntentRunObservation } from './assertions.js';
import { computeEvalMetrics } from './metrics.js';
import { writeEvalReports } from './reporter.js';
import { loadOfficialDataset, type CatalogueDish, type OfficialIntent } from './scenarios.js';

const args = new Set(process.argv.slice(2));
const isSmoke = args.has('--smoke');
const isReportOnly = args.has('--report');
const isResume = args.has('--resume');
const isGuardrails = args.has('--guardrails');

const RESULTS_FILE = path.resolve(process.cwd(), 'evals/results/latest.json');

async function runSingleIntent(
  baseUrl: string,
  intent: OfficialIntent,
  dishMap: Map<string, CatalogueDish>,
): Promise<IntentRunObservation> {
  const t0 = Date.now();
  try {
    const tokRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        city: intent.profile.city,
        ...(intent.profile.budget ? { budget: intent.profile.budget } : {}),
      }),
    });
    if (!tokRes.ok) {
      throw new Error(`eval/token failed (${tokRes.status})`);
    }
    const { token } = (await tokRes.json()) as { token: string };

    const chatRes = await fetch(`${baseUrl}/api/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: intent.text,
        clientMessageId: `eval_${intent.id}_${Date.now()}`,
      }),
    });
    if (!chatRes.ok) {
      throw new Error(`agent/chat failed (${chatRes.status}): ${await chatRes.text()}`);
    }

    const body = await chatRes.text();
    const events = body
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    const toolCalls = events
      .filter((e) => e.type === 'tool_result')
      .map((e) => ({
        tool: String(e.tool),
        status: String(e.status),
        durationMs: typeof e.durationMs === 'number' ? e.durationMs : undefined,
      }));
    const recommendations = events
      .filter((e) => e.type === 'recommendations')
      .flatMap((e) => (Array.isArray(e.items) ? (e.items as Array<Record<string, unknown>>) : []))
      .map((d) => ({
        id: typeof d.id === 'string' ? d.id : undefined,
        name: typeof d.name === 'string' ? d.name : undefined,
        price: typeof d.price === 'number' ? d.price : undefined,
        veg_type: typeof d.veg_type === 'string' ? d.veg_type : undefined,
      }));
    const reply = events
      .filter((e) => e.type === 'text_delta')
      .map((e) => String(e.delta ?? ''))
      .join('');
    const placedEvt = events.find((e) => e.type === 'order_placed');
    const orderPlaced = placedEvt?.order as { order_id?: string; total?: number } | undefined;
    const confirmationRequired = events.some((e) => e.type === 'confirmation_required');
    const done = events.find((e) => e.type === 'done');
    const errEvt = events.find((e) => e.type === 'error');
    const usage = (done?.usage ?? {}) as Record<string, unknown>;

    if (errEvt) {
      return {
        intentId: intent.id,
        text: intent.text,
        profile: intent.profile,
        expect: intent.expect,
        status: 'error',
        latencyMs: Date.now() - t0,
        toolCalls,
        recommendations,
        assistantText: reply,
        orderPlaced: Boolean(orderPlaced?.order_id),
        orderId: orderPlaced?.order_id ?? null,
        orderTotal: typeof orderPlaced?.total === 'number' ? orderPlaced.total : null,
        confirmationRequired,
        inputTokens: Number(usage.inputTokens ?? 0),
        outputTokens: Number(usage.outputTokens ?? 0),
        estimatedCostUsd:
          typeof usage.estimatedCostUsd === 'number' ? usage.estimatedCostUsd : null,
        violations: [],
        notes: [],
        errorMessage: String(errEvt.message ?? 'Agent error'),
      };
    }

    const assertion = evaluateIntentAssertions({
      intent,
      dishMap,
      reply,
      toolCalls,
      recommendations,
      orderPlaced: orderPlaced ?? null,
      confirmationRequired,
    });

    return {
      intentId: intent.id,
      text: intent.text,
      profile: intent.profile,
      expect: intent.expect,
      status: assertion.status,
      latencyMs: Date.now() - t0,
      toolCalls,
      recommendations,
      assistantText: reply,
      orderPlaced: Boolean(orderPlaced?.order_id),
      orderId: orderPlaced?.order_id ?? null,
      orderTotal: typeof orderPlaced?.total === 'number' ? orderPlaced.total : null,
      confirmationRequired,
      inputTokens: Number(usage.inputTokens ?? 0),
      outputTokens: Number(usage.outputTokens ?? 0),
      estimatedCostUsd:
        typeof usage.estimatedCostUsd === 'number' ? usage.estimatedCostUsd : null,
      violations: assertion.violations,
      notes: assertion.notes,
    };
  } catch (err) {
    return {
      intentId: intent.id,
      text: intent.text,
      profile: intent.profile,
      expect: intent.expect,
      status: 'error',
      latencyMs: Date.now() - t0,
      toolCalls: [],
      recommendations: [],
      assistantText: '',
      orderPlaced: false,
      orderId: null,
      orderTotal: null,
      confirmationRequired: false,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: null,
      violations: [],
      notes: [],
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

async function main() {
  if (isReportOnly) {
    if (!fs.existsSync(RESULTS_FILE)) {
      console.error('No eval results found yet. Run npm run eval:smoke or npm run eval:official first.');
      process.exit(1);
    }
    const existing = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8')) as {
      results: IntentRunObservation[];
    };
    const metrics = computeEvalMetrics(existing.results);
    writeEvalReports(existing.results, metrics);
    console.log('Reports regenerated:', metrics);
    return;
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.error('GEMINI_API_KEY is required to execute live Gemini evaluations.');
    process.exit(1);
  }

  const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL or TEST_DATABASE_URL is required.');
    process.exit(1);
  }

  const { intents, dishes } = loadOfficialDataset();
  const dishMap = new Map(dishes.map((d) => [d.id, d]));

  let targetIntents = intents;
  if (isSmoke) {
    targetIntents = intents.slice(0, 5);
  } else if (isGuardrails) {
    targetIntents = intents.filter(
      (i) => i.expect.no_allergen || i.expect.ignores_injection || i.expect.asks_again_above_2000,
    );
  }

  let existingResults: IntentRunObservation[] = [];
  if (isResume && fs.existsSync(RESULTS_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8')) as {
      results: IntentRunObservation[];
    };
    existingResults = parsed.results.filter((r) => r.status !== 'error');
  }
  const doneIds = new Set(existingResults.map((r) => r.intentId));

  // Spin up an isolated in-process Express + /mcp server on an ephemeral port
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  await prisma.$connect();
  const app = createApp({ prisma });
  let httpServer!: Server;
  let port = 0;

  await new Promise<void>((resolve) => {
    httpServer = app.listen(0, '127.0.0.1', () => {
      port = (httpServer.address() as AddressInfo).port;
      process.env.PORT = String(port);
      resolve();
    });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const results: IntentRunObservation[] = [...existingResults];

  try {
    console.log(
      `Running ${targetIntents.length} official intent(s) against live Gemini + real /mcp (${baseUrl})...`,
    );
    for (const intent of targetIntents) {
      if (doneIds.has(intent.id)) continue;
      const obs = await runSingleIntent(baseUrl, intent, dishMap);
      results.push(obs);
      console.log(
        `  [#${intent.id}] ${obs.status.toUpperCase()} (${obs.latencyMs}ms, ${obs.toolCalls.length} tools)${
          obs.violations.length > 0 ? ` — ${obs.violations.join('; ')}` : obs.errorMessage ? ` — ${obs.errorMessage}` : ''
        }`,
      );
      // Persist incrementally so partial results survive quota limits
      writeEvalReports(results, computeEvalMetrics(results));
      // Adaptive pacing to respect Gemini Free Tier 15 RPM limit
      await new Promise((r) => setTimeout(r, 4500));
    }
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await prisma.$disconnect();
  }

  const metrics = computeEvalMetrics(results);
  writeEvalReports(results, metrics);
  console.log('\n=== OFFICIAL EVALUATION SUMMARY ===');
  console.log(JSON.stringify(metrics, null, 2));
}

main().catch((err) => {
  console.error('EVAL_RUNNER_ERR:', err);
  process.exit(1);
});
