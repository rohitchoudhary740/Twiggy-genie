# V7 — Intelligent Autonomous Agent Report

## Problem Solved
Previously, when a customer said `"Order anything under 300"` or `"Kuch bhi accha order kar do"`, the agent asked unnecessary clarifying questions (*"Which restaurant?"*, *"Which cuisine?"*) instead of independently selecting an eligible option.

## Implemented Architecture
- **`packages/agent/src/nlp.ts`** — Zod-validated hybrid NLP & multi-strategy candidate ranking engine (`17` intent categories, `9` ranking strategies, English/Hindi Devanagari/Hinglish normalization, `per person` budget math, Asia/Kolkata time-of-day suitability, dish/cuisine exclusions).
- **`packages/agent/src/engine.ts`** — Autonomous delegated-selection fast path:
  1. `view_cart` (checks for existing nonempty cart — never silently overwrites it!)
  2. `search_restaurants` (applies hard diet, allergen, open status, city, budget, spice, and ETA filters)
  3. Deterministic candidate ranking & single best dish selection
  4. `add_to_cart` (with explicit `budget_override_rupees`)
  5. `preview_order` (authoritative server-side confirmation ID & preview)
  6. Stops cleanly at `AWAITING_CONFIRMATION` (never bypasses final purchase confirmation!)
- **Direct confirmation on approval:** When the customer replies `"Haan bhai, order kar do"` or `"Yes you can order"`, executes **only** `place_order` directly with zero Gemini round-trip.

## Zero-Click Latency Benefit
- Delegated selection (`"Order anything under 300"` → real dish picked, added, and previewed) runs **zero wasted Gemini round-trips**, avoiding Free Tier 15 RPM throttling and finishing in ~2–3 seconds over Neon PostgreSQL.
