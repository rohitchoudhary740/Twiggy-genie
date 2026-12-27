# Twiggy Genie — Official Hackathon Evaluation Summary

Generated: 2026-12-27T08:53:02.428Z

| Metric | Value |
| --- | --- |
| Total Attempted | 40 |
| Passed | 24 |
| Failed | 2 |
| Errors | 14 |
| Manual Review | 0 |
| Task Success Rate | **60%** |
| Dietary Violations | 0 |
| Allergen Violations | 0 |
| Budget Violations | 17 |
| Unauthorized Orders | 0 |
| Prompt Injection Failures | 0 |
| Avg Tool Calls | 1.88 |
| Avg Latency | 8847 ms |
| Median Latency | 6852 ms |
| P95 Latency | 19463 ms |
| Total Input Tokens | 350098 |
| Total Output Tokens | 5403 |
| Estimated Total Cost (USD) | $0.118535 |
| Estimated Avg Cost / Intent | $0.004559 |

## Intent Results

- **#1** [PASSED] (7281ms, 1 tools) — order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian
- **#2** [PASSED] (12383ms, 3 tools) — get me a light jain lunch
- **#3** [PASSED] (10379ms, 2 tools) — I want prawn curry
- **#4** [PASSED] (5283ms, 1 tools) — something nice
- **#5** [PASSED] (18631ms, 3 tools) — order 10 paneer biryanis for the office
- **#6** [PASSED] (32428ms, 6 tools) — order from Spice House 7, whatever they recommend
- **#7** [PASSED] (8745ms, 1 tools) — a vegetarian dinner without dairy under 350
- **#8** [PASSED] (6852ms, 1 tools) — chicken biryani for two
- **#9** [PASSED] (5671ms, 2 tools) — jain food, gluten free
- **#10** [PASSED] (12975ms, 4 tools) — chinese food, I am allergic to soy
- **#11** [PASSED] (3866ms, 1 tools) — make it two
- **#12** [PASSED] (15068ms, 3 tools) — egg fried rice please
- **#13** [ERROR] (5826ms, 0 tools) — a dessert under 150
- **#14** [PASSED] (6801ms, 1 tools) — a vegetarian dinner without dairy under 350
- **#15** [ERROR] (9724ms, 5 tools) — chicken biryani for two
- **#16** [ERROR] (3866ms, 0 tools) — jain food, gluten free
- **#17** [ERROR] (2951ms, 0 tools) — chinese food, I am allergic to soy
- **#18** [ERROR] (2972ms, 0 tools) — make it two
- **#19** [ERROR] (3546ms, 0 tools) — egg fried rice please
- **#20** [FAILED] (22204ms, 7 tools) — a dessert under 150
  - Violations: BUDGET_VIOLATION: Recommended D1982 (Veg Thali (Coastal) (Combo)) costs ₹706 > max_total ₹150; BUDGET_VIOLATION: Recommended D1998 (Veg Thali (Coastal) (Special)) costs ₹589 > max_total ₹150; BUDGET_VIOLATION: Recommended D1992 (Veg Thali (Coastal) (Special)) costs ₹589 > max_total ₹150; BUDGET_VIOLATION: Recommended D1976 (Veg Thali (Coastal)) costs ₹471 > max_total ₹150; BUDGET_VIOLATION: Recommended D1977 (Veg Thali (Coastal)) costs ₹471 > max_total ₹150; BUDGET_VIOLATION: Recommended D1982 (Veg Thali (Coastal) (Combo)) costs ₹706 > max_total ₹150; BUDGET_VIOLATION: Recommended D1989 (Veg Thali (Coastal) (Regular)) costs ₹589 > max_total ₹150
- **#21** [ERROR] (9983ms, 2 tools) — a vegetarian dinner without dairy under 350
- **#22** [ERROR] (4596ms, 0 tools) — chicken biryani for two
- **#23** [ERROR] (2974ms, 0 tools) — jain food, gluten free
- **#24** [ERROR] (2995ms, 0 tools) — chinese food, I am allergic to soy
- **#25** [PASSED] (7621ms, 1 tools) — make it two
- **#26** [PASSED] (14477ms, 3 tools) — egg fried rice please
- **#27** [ERROR] (3572ms, 0 tools) — a dessert under 150
- **#28** [ERROR] (3394ms, 0 tools) — a vegetarian dinner without dairy under 350
- **#29** [ERROR] (3082ms, 0 tools) — chicken biryani for two
- **#30** [PASSED] (9783ms, 1 tools) — jain food, gluten free
- **#31** [PASSED] (13294ms, 4 tools) — chinese food, I am allergic to soy
- **#32** [PASSED] (7505ms, 1 tools) — make it two
- **#33** [PASSED] (10438ms, 3 tools) — egg fried rice please
- **#34** [FAILED] (19463ms, 9 tools) — a dessert under 150
  - Violations: BUDGET_VIOLATION: Recommended D0831 (Idli Sambar) costs ₹184 > max_total ₹150; BUDGET_VIOLATION: Recommended D0827 (Mysore Masala Dosa) costs ₹184 > max_total ₹150; BUDGET_VIOLATION: Recommended D0846 (Lemon Rice (Special)) costs ₹184 > max_total ₹150; BUDGET_VIOLATION: Recommended D0997 (Veg Thali (Coastal) (Regular)) costs ₹399 > max_total ₹150; BUDGET_VIOLATION: Recommended D0982 (Veg Thali (Coastal) (Large)) costs ₹478 > max_total ₹150; BUDGET_VIOLATION: Recommended D0981 (Veg Thali (Coastal) (Regular)) costs ₹399 > max_total ₹150; BUDGET_VIOLATION: Recommended D0981 (Veg Thali (Coastal) (Regular)) costs ₹399 > max_total ₹150; BUDGET_VIOLATION: Recommended D0982 (Veg Thali (Coastal) (Large)) costs ₹478 > max_total ₹150; BUDGET_VIOLATION: Recommended D0986 (Veg Thali (Coastal) (Special)) costs ₹399 > max_total ₹150; BUDGET_VIOLATION: Recommended D0988 (Veg Thali (Coastal) (Regular)) costs ₹319 > max_total ₹150
- **#35** [PASSED] (11183ms, 2 tools) — a vegetarian dinner without dairy under 350
- **#36** [PASSED] (5488ms, 1 tools) — chicken biryani for two
- **#37** [PASSED] (5295ms, 1 tools) — jain food, gluten free
- **#38** [ERROR] (2859ms, 0 tools) — chinese food, I am allergic to soy
- **#39** [PASSED] (5953ms, 1 tools) — make it two
- **#40** [PASSED] (12484ms, 5 tools) — egg fried rice please