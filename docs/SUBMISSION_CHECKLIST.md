# Twiggy Genie — Submission Checklist

- [x] Official dataset intact (`120` restaurants, `3,000` dishes, `40` intents, `6` cities)
- [x] `POST /api/eval/token` mints isolated users matching exact hackathon contract
- [x] Official remote Streamable HTTP MCP server at `/mcp` with all 8 required tools
- [x] `npm run verify:mcp` acceptance script created (`scripts/verify-mcp.ts`)
- [x] V10 baseline evaluation preserved in `evals/results/history/v10-baseline/`
- [x] V12 budget propagation fix + regression test for `#20` and `#34`
- [x] Constraint Negotiation Engine (`packages/safety/src/negotiation.ts`)
- [x] Explainable Recommendation Engine (`packages/safety/src/explain.ts`)
- [x] Time-Aware IST Engine (`packages/agent/src/time-context.ts`)
- [x] Read-only `/evaluation` dashboard + sanitized `GET /api/eval/results`
- [x] `.env` excluded by `.gitignore`; no secrets printed or committed
- [ ] Optional: Add `SARVAM_API_KEY` in `.env` for cloud Indian female voice
- [ ] Optional: Re-run remaining 14 rate-limited official intents once quota resets
- [ ] Manual: Push clean repo to GitHub & deploy frontend (Vercel) + backend (Render)
