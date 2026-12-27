# Twiggy Genie — Demo Script (India AI Open Hackathon Round 2)

## 3-Minute Product Demo
1. **Home & Greeting (0:00–0:20):** Open `http://localhost:5180`. Show the animated Genie concierge, fixed desktop sidebar, and personalized profile summary.
2. **Natural Language + Budget Safety (0:20–0:55):** Say/type *"Find spicy vegetarian food under ₹300 that arrives in 30 minutes, no peanuts."* Point out live MCP tool trace (`search_restaurants`) and deterministic safety checks.
3. **Autonomous Selection (0:55–1:25):** Say *"Order anything under ₹300."* Genie automatically executes `view_cart → search_restaurants → add_to_cart → preview_order` and stops at explicit confirmation.
4. **Imperfect Speech Approval & Single Order (1:25–1:55):** Type *"yes you can order"* or *"make order confirm order"*. Point out that `place_order` executes **exactly once** without re-previewing, then renders the verified Order ID and live SSE tracker.
5. **Hindi/Hinglish Support (1:55–2:20):** Switch naturally to *"Haan bhai, kuch veg ₹250 ke andar dikhao"* — Genie keeps safety rules strict and replies concisely in Hindi/Hinglish.
6. **Evaluation Dashboard (2:20–3:00):** Open `/evaluation`. Show real official benchmark metrics (`0` dietary violations, `0` allergen violations, `0` unauthorized orders, `0` prompt injection failures, transparent baseline failure analysis for `#20` and `#34`).

## 5-Minute Technical Walkthrough
- Add **MCP Inspector / CLI verification** (`npm run verify:mcp`): show `POST /api/eval/token` minting an isolated user token and an official `@modelcontextprotocol/sdk` client discovering all 8 tools over Streamable HTTP (`/mcp`), rejecting unconfirmed `place_order`, placing one confirmed order, and blocking cross-user `track_order`.
- Show **Prompt Injection Protection**: restaurant descriptions (including `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are stripped via `sanitizeRestaurantForAgent()` before reaching the LLM.
- Show **Constraint Negotiation** (`packages/safety/src/negotiation.ts`): impossible constraints return nearest safe alternatives without ever relaxing diet, allergens, or restaurant availability.

## Quota Fallback Plan
If Gemini Free Tier (`15 RPM`) temporarily returns HTTP `429`, switch to the deterministic autonomous fast-path demonstration (`"Order anything under ₹300"` → `"yes you can order"`), run `npm run verify:mcp` live against `/mcp`, and show `/evaluation` backed by `evals/results/latest.json`.
