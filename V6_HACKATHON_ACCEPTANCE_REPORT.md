# V6 — Hackathon Acceptance Report

## Automated Verification Summary
- **`npm run test:agent`** (`tests/unit/agent.test.ts`): **18 / 18 passed** (exact `"yes you can order"` regression, 5-way English/Hindi/Hinglish router, `ruk jao` rejection, ambiguous `okay` clarification, hallucinated success blocking, high-value 2-step approval, malformed response handling).
- **`npm run test:mcp`** (`tests/integration/mcp.integration.test.ts`): **5 / 5 passed** (official SDK Streamable HTTP client against live `/mcp` + Neon PostgreSQL, all 8 tools, prompt-injection stripping on all 8 flagged records).
- **`npm run test:integration`** (`tests/integration/api.integration.test.ts`): **6 / 6 passed**.
- **`tests/unit/`** (`safety.test.ts`, `dataset.test.ts`, `eta.test.ts`): **29 / 29 passed**.
- **Total automated tests:** **58 / 58 passed**.
- **`npm run lint` (`eslint . --max-warnings 0`):** **PASSED (0 errors, 0 warnings)**.
- **`npm run typecheck` (all 7 workspaces):** **PASSED (0 errors)**.

## Live End-to-End Browser-Path Verification (Neon PostgreSQL)
| Flow | Result | Evidence |
| --- | --- | --- |
| `"Order this for me"` | **PASSED** | `view_cart` (444ms) → `preview_order` (1097ms), paused at `AWAITING_CONFIRMATION` |
| `"Yes you can order."` | **PASSED** | **Only** `place_order` (2074ms) called — persisted order **`cmy5ga8c500c5fj4ksagas6ov`** (₹148), cart cleared to 0 items |
| Official Eval Smoke (`npm run eval:smoke`) | **4/4 completed passed** | 0 dietary, 0 allergen, 0 budget, 0 unauthorized orders, 0 prompt-injection violations (`#5` paused on Free Tier 15 RPM) |
| Desktop Fixed Sidebar (Playwright Chrome) | **7/7 passed** | **0.0px drift** across `1821px` scroll |

## Measured Latency
- Deterministic explicit confirmation (`"Yes you can order."` → real Neon order): **~2.1s** (zero LLM round-trip!).
- General Gemini + MCP search turn: **~5.3s–8.4s** avg depending on tool call count and Neon RTT.

## Known Limitations
- Gemini Free Tier key is capped at 15 requests/minute (`429 RESOURCE_EXHAUSTED`); `evals/runner.ts --official --resume` resumes cleanly without restarting passed intents.
- Hardware microphone audio capture should be smoke-tested manually in Chrome before pitching.
