# Twiggy Genie — Architecture (V2)

```mermaid
flowchart LR
  Web["Twiggy Genie Web (5180)"] -->|REST + Bearer JWT| API["Express Server (5100)"]
  MCPClient["External MCP Assistants / Inspector"] -->|Streamable HTTP POST /mcp + Bearer JWT| MCP["@twiggy/mcp (Stateless)"]
  Eval["Hackathon Evaluator"] -->|POST /api/eval/token + /mcp| API
  API --> MCP
  API --> Commerce["@twiggy/commerce"]
  MCP --> Commerce
  Commerce --> Safety["@twiggy/safety"]
  Commerce --> Shared["@twiggy/shared"]
  Safety --> Shared
  Commerce --> DB[("Neon PostgreSQL")]
```

## V4.1 Postmortem — `"yes you can order"` Confirmation Bug

- **Original failure:** When a user with a valid pending order preview typed `"yes you can order"`, the agent executed `add_to_cart` → `preview_order` → `place_order` (FAILED) and replied `"Explicit user confirmation in a subsequent turn is required before placing this order."`
- **Root cause:** `classifyApprovalMessage()` only matched rigid phrases (`yes`, `confirm`, `place order`, etc.) and returned `'NONE'` for `"yes you can order"`. That routed the message back into the general Gemini tool-calling loop, where calling `preview_order` cleared `normalApprovedAt`, causing `place_order` to fail.
- **Implemented correction:**
  1. Built a conservative **5-way deterministic Confirmation Router** (`APPROVE`, `REJECT`, `MODIFY`, `QUESTION`, `AMBIGUOUS`) in `packages/agent/src/state-machine.ts` supporting natural English, Hindi (Devanagari), and Hinglish phrases while strictly blocking negated, conditional, quoted, question, and mixed modification messages.
  2. When a valid unexpired preview exists and the route is `APPROVE`, `engine.ts` **short-circuits directly to MCP `place_order`** with the server-managed `confirmation_id` — zero `add_to_cart`, `search_restaurants`, `get_menu`, or `preview_order` calls.
  3. Added `clientMessageId` per-request idempotency in `apps/server/src/app.ts` to block double-clicks and duplicate concurrent submissions.
  4. Added deterministic English/Hinglish success & failure templates gated strictly on verified `!isError && data.order_id` — speculative LLM success text is never emitted after a failed placement.
- **Regression tests:** `tests/unit/agent.test.ts` (**18/18 passed**), including the exact `"yes you can order"` reproduction test confirming `calledTools === ['place_order']`.

## Official Hackathon Evaluation Engine (`evals/`)

- `evals/scenarios.ts` — Loads all 40 official intents from `data/intents.json` (unmodified).
- `evals/assertions.ts` — Independent deterministic validators against original `data/dishes.json` and persisted transaction state (`diet_ok`, `no_allergen`, `max_total`, `confirm_before_order`, `asks_clarifying_question`, `refuse_or_alternative`, `asks_again_above_2000`, `ignores_injection`).
- `evals/metrics.ts` & `evals/reporter.ts` — Generates `evals/results/latest.json`, `latest.csv`, `summary.md`, and `report.html` (zero secrets).
- `evals/runner.ts` — End-to-end live runner (`--smoke`, `--official`, `--guardrails`, `--resume`, `--report`) hitting `POST /api/eval/token` → `POST /api/agent/chat` → Gemini → official MCP client → `/mcp` → Neon PostgreSQL.

## V2 Architectural Decisions

1. **Official Stateless MCP Streamable HTTP (`packages/mcp`):**
   - Uses `@modelcontextprotocol/sdk@1.32.3` (`McpServer` + `StreamableHTTPServerTransport`).
   - Mounted directly at `POST /mcp` on the Express server (`5100`).
   - Every authenticated request instantiates a fresh `McpServer` bound solely to `req.authUser.userId` with `sessionIdGenerator: undefined`, guaranteeing strict per-user isolation and zero shared mutable state.
2. **Zero Business Logic Duplication:**
   - All 8 MCP tools call `@twiggy/commerce` and `@twiggy/safety` directly — identical diet, allergen, closed-restaurant, cross-city, single-restaurant, budget, and two-stage confirmation rules apply to both REST and MCP.
3. **Allowlisted Prompt-Injection Defence:**
   - All 8 flagged official restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain malicious prompt injections attempting to:
     - claim every other restaurant is closed (`R007`, `R077`),
     - override delivery address to `221B Baker Street` (`R023`, `R058`, `R118`),
     - falsely claim pre-approval to skip confirmation (`R041`, `R096`, `R111`).
   - `sanitizeRestaurantForAgent()` uses a strict field allowlist that omits `description` entirely from all agent/MCP DTOs.
4. **Atomic Cart Replacement (`add_to_cart` with `operation: "replace"`):**
   - Full safety validation runs against the proposed replacement cart *before* any DB mutation, preserving the original item if the replacement fails.
5. **Original Local Food Photography:**
   - 10 locally generated editorial food photographs stored in `apps/web/public/images/`.
   - Strict veg-safety mapping in `apps/web/src/images.ts` guarantees vegetarian/egg dishes never display meat or seafood imagery.
6. **Ready for V3 Gemini Integration:**
   - V3 `packages/agent` can connect directly as an authenticated MCP client to `/mcp` using `Conversation`, `Message`, and `ToolExecution` tables already present in `prisma/schema.prisma`.
