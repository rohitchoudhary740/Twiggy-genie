# Twiggy Genie — V3 (Gemini AI Agent, Fixed Sidebar & Official MCP Server)

AI-powered conversational food ordering platform built for the **India AI Open Hackathon Round 2 — AI Engineer (Build)**.

> **Status (V3):** Fixed ChatGPT-style `100dvh` sidebar layout, real `@google/genai` streaming tool-calling agent (`packages/agent`) wired directly to the official `/mcp` Streamable HTTP server via `@modelcontextprotocol/sdk` client, deterministic transaction state machine, English/Hindi/Hinglish approval & ordinal resolution, conversation history APIs (`/api/conversations`), streaming NDJSON chat (`POST /api/agent/chat`), rich recommendation cards, live tool trace, and live cart synchronization.
> **Note:** Set `GEMINI_API_KEY` (and optional `GEMINI_MODEL`, default `gemini-2.5-flash`) in your root `.env` to activate live Gemini responses. When unset, `POST /api/agent/chat` returns HTTP `503` (`AI_PROVIDER_NOT_CONFIGURED`) without generating fake AI output.

## Architecture Overview

- **`apps/server`**: Express.js + TypeScript REST API & remote MCP Streamable HTTP endpoint (`/mcp`) on port **`5100`**.
- **`apps/web`**: Redesigned React + Vite + Tailwind CSS + Framer Motion + Lucide React consumer web app on port **`5180`**.
- **`packages/mcp`**: Official TypeScript MCP SDK (`@modelcontextprotocol/sdk@1.32.3`) server exposing all 8 required tools over stateless Streamable HTTP.
- **`packages/commerce`**: Transport-independent services (`AuthService`, `CatalogService`, `CartService`, `OrderService`) reused directly by both REST and MCP.
- **`packages/safety`**: Central deterministic safety & policy engine + allowlisted `sanitizeRestaurantForAgent()` DTO sanitizer.
- **`packages/shared`**: Shared constants, city coordinates, allergen normalizer, Haversine ETA engine, Zod schemas, and `AppError`.
- **`packages/agent`**: Placeholder for V3 Gemini conversational AI agent.

## Official MCP Server (`/mcp`)

- **Endpoint:** `POST http://localhost:5100/mcp`
- **Transport:** Stateless Streamable HTTP (`sessionIdGenerator: undefined`) — zero mutable cross-user state shared across clients.
- **Authentication:** `Authorization: Bearer <token>` (tokens minted by `POST /api/eval/token` or `/api/auth/login` work directly). Missing/invalid/expired tokens return `401`. Never accepts `userId` from tool arguments.

### Registered Tools (All 8 Exact Names)
1. `search_restaurants` — City, query, cuisine, diet, allergen exclusions, price, rating, spice, ETA, availability, pagination.
2. `get_menu` — Original restaurant IDs (`R001`..`R120`), eligibility info, spice, allergens, ETA.
3. `add_to_cart` — Supports `operation`: `add` (default), `set_quantity`, `remove`, and atomic `replace` (`replace_dish_id`).
4. `view_cart` — Itemized totals in INR, ETA, budget status, and safety checks.
5. `preview_order` — Generates cryptographically secure single-use `confirmation_id` (5-min TTL).
6. `place_order` — Requires valid unexpired `confirmation_id`; orders above ₹2,000 require separate explicit human approval (`additional_confirmation_acknowledged: true`).
7. `track_order` — Real database-backed order status and lifecycle history.
8. `cancel_order` — Allowed during `PLACED` and `ACCEPTED` stages only.

### Connecting with MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport Type:** Streamable HTTP
- **URL:** `http://localhost:5100/mcp`
- **Header:** `Authorization: Bearer <token_from_POST_/api/eval/token>`

*(Note: Mint a fresh test token first via `POST http://localhost:5100/api/eval/token`.)*

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Starts backend (`5100`) and frontend (`5180`) concurrently |
| `npm run build` | Generates Prisma client and builds all workspaces |
| `npm run lint` | Runs ESLint with `--max-warnings 0` |
| `npm run typecheck` | Runs strict TypeScript checks across all workspaces |
| `npm run test` | Runs unit tests (`tests/unit`) |
| `npm run test:integration` | Runs REST PostgreSQL integration tests |
| `npm run test:mcp` | Runs official MCP SDK Streamable HTTP client integration tests |
| `npm run test:all` | Runs all unit, REST integration, and MCP integration tests |
| `npm run data:validate` | Validates official dataset counts, IDs, FKs, and flags suspicious records |
| `npm run db:seed` | Fast batched idempotent seed (120 restaurants, 3,000 dishes) |

## Technical Preview vs. Human Approval
- **`preview_order`** performs **technical validation** (diet, allergens, open status, city, budget, cart fingerprint, price revalidation) and returns a single-use `confirmation_id`.
- **`place_order`** requires **explicit human confirmation** by the MCP client. High-value orders (> ₹2,000) require a separate explicit approval step (`additional_confirmation_acknowledged: true`) that no default boolean or automatic retry can satisfy.

## Known Limitations (V2)
- Full conversational Gemini AI agent (`packages/agent`) is planned for V3; the V2 composer performs deterministic filter extraction against the real backend search API without generating fake AI replies.
- Order progression uses accelerated demo timings persisted in PostgreSQL (no fake GPS or delivery partner data).
