# V6 — Real Order Placement Fix

## Root Cause
When a user with a valid pending order preview sent natural confirmation text such as `"yes you can order"`, the previous rigid regex matcher in `packages/agent/src/state-machine.ts` returned `'NONE'`. That routed the confirmation back into the general Gemini tool-calling loop, where the model called `preview_order` again — clearing `normalApprovedAt` — and causing `place_order` to fail with `"Explicit user confirmation in a subsequent turn is required before placing this order."`

## Fix Implemented
1. **5-Way Deterministic Confirmation Router (`packages/agent/src/state-machine.ts`):**
   - Classifies replies while a preview awaits approval into `APPROVE | REJECT | MODIFY | QUESTION | AMBIGUOUS`.
   - Recognizes natural English (`"yes you can order"`, `"go ahead and order"`), Hindi Devanagari (`"हाँ कर दो"`, `"ऑर्डर कर दो"`), and Hinglish (`"haan kar do"`, `"haan bhai order kar de"`).
   - Strictly blocks negated, conditional, quoted, question, and mixed modification phrases (`"yes but make it two"`, `"ruk jao"`, `"what happens if I say yes"`, `"okay"`).
2. **Direct Deterministic `place_order` Short-Circuit (`packages/agent/src/engine.ts`):**
   - On `APPROVE` with a valid unexpired preview, executes **only MCP `place_order` once** with the server-managed `confirmation_id` — zero Gemini round-trip, zero `add_to_cart`, zero `preview_order`.
   - Preserves two-step explicit approval for orders > ₹2,000.
   - Emits deterministic English/Hinglish success or failure copy strictly gated on `!isError && data.order_id`.
3. **Request Idempotency (`apps/server/src/app.ts` & `apps/web/src/App.tsx`):**
   - Every chat request attaches a unique `clientMessageId` guarded server-side against double-click / concurrent duplicate submissions.

## Verified Live Outcome (Neon PostgreSQL)
- **Dish:** `D2556` (`Rasmalai (Large)`, ₹148, `R103` Green Cafe 103)
- **Turn 1 (`"Order this for me"`):** `["view_cart:completed(444ms)", "preview_order:completed(1097ms)"]` → `txState: AWAITING_CONFIRMATION`
- **Turn 2 (`"Yes you can order."`):** `["place_order:completed(2074ms)"]` → `txState: ORDER_PLACED`
- **Persisted Order ID:** `cmy5ga8c500c5fj4ksagas6ov` (`status: PLACED`, `total: 148`)
- **Cart After Order:** `0 items, total ₹0`
