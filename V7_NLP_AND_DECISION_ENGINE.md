# V7 — Hybrid NLP & Decision Engine

## Intent Categories (Zod-Validated)
`DELEGATED_ORDER`, `SPECIFIC_DISH_ORDER`, `FOOD_DISCOVERY`, `RECOMMENDATION`, `QUICK_DELIVERY`, `BUDGET_MEAL`, `HEALTH_PREFERENCE`, `REORDER`, `CART_MODIFICATION`, `ITEM_REPLACEMENT`, `CART_REVIEW`, `ORDER_CONFIRMATION`, `ORDER_REJECTION`, `ORDER_TRACKING`, `ORDER_CANCELLATION`, `GENERAL_QUESTION`, `AMBIGUOUS_REQUEST`.

## Multilingual Normalization (EN / HI / Hinglish)
- Word numbers: `three hundred`, `teen sau`, `तीन सौ`, `two fifty`, `dhai sau`, `paanch sau`, `5 sau`.
- Budget math: `"under ₹300"`, `"300 ke andar"`, `"₹300 for two people"` (`300` total), `"₹300 per person for two"` (`600` total), ranges (`"200 to 300"`).
- Exclusions: `"no paneer"`, `"except chinese"`, `"bina mushroom"`.
- Safety negation: `"Order mat karo"` is never parsed as delegated ordering or approval.

## Deterministic Ranking Strategies
Hard filters (diet, declared allergens, open status, city, budget, explicit exclusions) ALWAYS run before ranking.
- `BALANCED` (rating 25%, speed 20%, budget suitability 20%, Asia/Kolkata time-of-day 15%, meal bias 20%)
- `CHEAPEST`, `FASTEST`, `TOP_RATED`, `SPICIEST`, `MILD`, `SURPRISE`, `MEAL_FOCUSED`
- Stable tie-breaking by dish ID for reproducible tests.

## Clarifying Questions Policy
- **Delegated** (`"Order anything under 300"`, `"You decide"`, `"Surprise me"`, `"Kuch bhi accha order kar do"`): **0 unnecessary questions** → selects, adds, previews.
- **Ambiguous** (`"Something nice"`, `"Make it two"` with no context): **1 concise clarifying question**.
