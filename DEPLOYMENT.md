# Twiggy Genie — Deployment Guide

## Recommended Production Topology
- **Frontend (`apps/web`):** Vercel / Netlify static hosting
- **Backend + Remote MCP Server (`apps/server`):** Render / Railway persistent Node.js service
- **Database:** Existing Neon PostgreSQL (`DATABASE_URL`)

## Backend Environment Variables
```env
DATABASE_URL=postgresql://...
JWT_SECRET=<strong-random-32+-chars>
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash
PORT=5100
FRONTEND_URL=https://your-frontend-domain.vercel.app
DELIVERY_SPEED_KMPH=20
CONFIRMATION_TTL_SECONDS=300
```

## Build & Start Commands
- **Backend build:** `npm run prisma:generate && npm run build --workspace=@twiggy/shared && npm run build --workspace=@twiggy/safety && npm run build --workspace=@twiggy/commerce && npm run build --workspace=@twiggy/mcp && npm run build --workspace=@twiggy/agent && npm run build --workspace=@twiggy/server`
- **Backend start:** `npm run start --workspace=@twiggy/server`
- **Frontend build:** `npm run build --workspace=@twiggy/web` (output: `apps/web/dist`)

## Required Public Routes
- `GET /api/health` — Health & DB connectivity probe
- `POST /api/eval/token` — Mandatory hackathon evaluation token minting endpoint
- `POST /mcp` — Official stateless Streamable HTTP MCP endpoint (`Authorization: Bearer <token>`)
- `POST /api/agent/chat` — Authenticated NDJSON streaming AI agent endpoint
- `GET /api/orders/:id/events` — Authenticated SSE order tracking stream

> **Note:** Never commit `.env` or API keys to Git. Do not claim public deployment until the deployed URLs are live and verified with `/api/health` and `/mcp`.
