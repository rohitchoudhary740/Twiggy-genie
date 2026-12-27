# Twiggy Genie — Final Acceptance Report (V12)

Date: 2026-12-27

## Requirements Traceability

| ID | Requirement | Key Files | Verification Evidence | Status |
| --- | --- | --- | --- | --- |
| M1 | Authentication & profile isolation | `packages/commerce`, `apps/server/src/app.ts` | Integration tests + `verify:mcp` cross-user check | PASS |
| M2 | Commerce API (catalog, cart, preview, order, SSE) | `packages/commerce`, `apps/server/src/app.ts` | 6 API integration tests + live Neon order verified | PASS |
| M3 | Remote Streamable HTTP MCP server (`/mcp`, 8 tools) | `packages/mcp`, `scripts/verify-mcp.ts` | 5 MCP integration tests + official SDK script | PASS |
| M4 | Genie AI agent (Gemini 2.5 Flash + MCP client) | `packages/agent/src/engine.ts`, `provider.ts`, `semantic-intent.ts` | 27 agent unit tests + 26 completed official evals | PASS |
| M5 | Deterministic safety guardrails & budget enforcement | `packages/safety/src/index.ts`, `negotiation.ts`, `explain.ts` | 21 safety unit tests + V12 budget propagation test | PASS |
| M6 | Official 40-intent evaluation framework | `evals/`, `evals/results/history/v10-baseline/` | 40 attempted, 26 completed (24 passed, 2 failed, 14 HTTP 429) | PARTIAL |
| G1 | Streaming NDJSON + live tool trace | `apps/server/src/app.ts`, `apps/web/src/components/ChatView.tsx` | Build + unit + live browser verified | PASS |
| G2 | Preference memory from order history | `packages/commerce`, `packages/agent/src/nlp.ts` | Order history endpoints + ranking hooks | PARTIAL |
| G3 | Live order tracking in chat via SSE | `apps/server/src/app.ts`, `apps/web/src/components/OrdersView.tsx` | Authenticated SSE endpoint `/api/orders/:id/events` | PASS |
| B1 | Voice ordering (unified single-mic + Sarvam/Gemini/Browser TTS) | `apps/web/src/hooks/useGenieVoiceConversation.ts`, `packages/agent/src/speech/` | Build + diagnostics; cloud Indian female TTS requires `SARVAM_API_KEY` | PARTIAL |
| B2 | Hindi, English, and Hinglish support | `packages/agent/src/conversation/language-detector.ts`, `state-machine.ts` | Unit tests covering EN/HI/Hinglish routing & switching | PASS |
| B3 | Optional group ordering | Not implemented (P2 deferred) | Documented in `docs/KNOWN_LIMITATIONS.md` | SKIPPED |
| B4 | Time-aware recommendations (`Asia/Kolkata`) | `packages/agent/src/time-context.ts` | Unit tested across all 5 IST meal periods with injectable clock | PASS |

## Evaluation Baseline (Preserved in `evals/results/history/v10-baseline/`)
- **Attempted:** 40 | **Completed:** 26 | **Passed:** 24 | **Failed:** 2 (`#20`, `#34`) | **Rate-limited (429):** 14
- **Dietary Violations:** 0 | **Allergen Violations:** 0 | **Unauthorized Orders:** 0 | **Prompt Injection Failures:** 0
- **Budget Violations (baseline):** 17 (all from `#20` and `#34`, fixed in V12 via centralized `effectiveMaxPrice` enforcement inside `engine.ts` and `extractRecommendations`)
- **Avg Tool Calls:** 1.88 | **Avg Latency:** 8,847 ms | **Median:** 6,852 ms | **P95:** 19,463 ms
- **Tokens:** 350,098 input / 5,403 output | **Est. Total Cost:** $0.118535
