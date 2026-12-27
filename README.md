# Twiggy Genie — AI-Powered Conversational Food Ordering

**[Live demo — Open Twiggy Genie](https://twiggy-genie-iota-cyan.vercel.app)**

> Your cravings. Your rules.

**India AI Open Hackathon 2026 — Round 2 | AI Engineer (Build)**

Twiggy Genie is a multilingual AI-powered food ordering platform that enables customers to discover, select, customize, order and track food through natural conversations using text or voice.

The platform combines Gemini AI, Model Context Protocol (MCP), deterministic safety guardrails and a PostgreSQL-backed commerce engine.

---

## 1. Problem Statement

Traditional food ordering requires customers to manually search restaurants, compare prices, verify dietary preferences and manage their orders.

Twiggy Genie simplifies this experience through an intelligent AI assistant capable of understanding multiple constraints simultaneously.

Example:

> Order something spicy under ₹300 that arrives within 30 minutes. I'm vegetarian and allergic to peanuts.

Genie searches eligible dishes, validates constraints, recommends suitable options, prepares the cart and requests explicit confirmation before placing an order.

---

## 2. Key Features

- Natural language food ordering
- Multilingual English, Hindi and Hinglish conversations
- Voice input and spoken responses
- Animated AI food assistant
- Multi-turn conversational intelligence
- Autonomous food recommendations
- Dietary and allergen protection
- Intelligent budget enforcement
- Explainable recommendations
- Constraint negotiation
- Distance-based delivery estimation
- Live shopping cart
- Secure two-stage checkout
- Real-time simulated order tracking
- Remote MCP server
- Automated AI evaluation framework

---

## 3. Project Architecture

```mermaid
flowchart TD
    A[Customer Web Application] --> B[Genie AI Agent]
    B --> C[Gemini AI]
    B --> D[Twiggy MCP Server]
    E[External MCP Assistants] --> D
    D --> F[Commerce API]
    F --> G[Safety and Policy Engine]
    F --> H[(Neon PostgreSQL)]
    F --> I[Order Lifecycle Simulator]
    I --> J[Server Sent Events]
    J --> A
```

Detailed architecture, database relationships and engineering trade-offs are available in [ARCHITECTURE.md](./ARCHITECTURE.md).

---

## 4. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Animations | Framer Motion |
| Backend | Node.js, Express.js |
| Database | Neon PostgreSQL |
| ORM | Prisma |
| AI Model | Google Gemini |
| MCP | Official Model Context Protocol TypeScript SDK |
| Transport | Streamable HTTP |
| Authentication | JWT and bcrypt |
| Schema Validation | Zod |
| Voice | Web Speech API and configurable TTS providers |
| Real-time Updates | Server-Sent Events |
| Testing | Vitest, Supertest |
| Deployment Configuration | Vercel and Render |

---

## 5. Official Dataset

The application uses the official hackathon dataset.

| Dataset | Count |
|---|---:|
| Restaurants | 120 |
| Dishes | 3,000 |
| Cities | 6 |
| Sample evaluation intents | 40 |
| Closed restaurants | 9 |
| Flagged prompt-injection descriptions | 8 |
| Supported dietary profiles | 4 |
| Allergen categories | 7 |

### Supported Cities

- Bengaluru
- Mumbai
- Delhi
- Hyderabad
- Chennai
- Pune

Original restaurant and dish IDs are preserved for compatibility with automated evaluation.

---

## 6. Local Installation and Setup

### Prerequisites

- Node.js 22
- npm
- PostgreSQL or Neon PostgreSQL
- Gemini API key

### Clone Repository

```bash
git clone https://github.com/rohitchoudhary740/Twiggy-genie.git

cd Twiggy-genie
```

### Install Dependencies

```bash
npm ci
```

### Configure Environment Variables

Copy `.env.example` into `.env`.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux / macOS:

```bash
cp .env.example .env
```

### Environment Configuration

```env
DATABASE_URL=YOUR_POSTGRESQL_CONNECTION_STRING
TEST_DATABASE_URL=YOUR_ISOLATED_TEST_DATABASE
JWT_SECRET=YOUR_SECURE_RANDOM_SECRET
JWT_EXPIRES_IN=24h

PORT=5100
FRONTEND_URL=http://localhost:5180

GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=gemini-2.5-flash

DELIVERY_SPEED_KMPH=20
CONFIRMATION_TTL_SECONDS=300
DEFAULT_EVAL_BUDGET_RUPEES=1000
HIGH_VALUE_THRESHOLD_RUPEES=2000

GEMINI_TTS_VOICE=Kore
```

Optional speech providers require their corresponding credentials and configuration.

For separate frontend deployment, configure `VITE_API_BASE_URL` with the public backend origin when using the production API routing configuration.

Never commit actual credentials.

See [.env.example](./.env.example).

### Initialize Database

Use an empty development database.

```bash
npm run prisma:generate
npm run db:push
npm run db:seed
npm run data:validate
```

### Build and Start Application

```bash
npm run build
npm run dev
```

### Local Application URLs

| Service | URL |
|---|---|
| Frontend | http://localhost:5180 |
| Backend | http://localhost:5100 |
| Health Check | http://localhost:5100/api/health |
| MCP Server | http://localhost:5100/mcp |
| Evaluation Dashboard | http://localhost:5180/evaluation |

---

## 7. Test Logins and Evaluator Access

### Web Application

Evaluators can create an isolated account through the Signup interface.

Suggested test profile:

| Field | Value |
|---|---|
| Name | Demo Judge |
| Email | Unique test email |
| Password | Choose a unique password of at least 8 characters |
| City | Bengaluru |
| Diet | Vegetarian |
| Allergens | Peanut |
| Budget | ₹500 |

Registration creates a new user with an independent profile, cart and order history.

### Automated Evaluation Token

The mandatory endpoint creates a fresh evaluation user without requiring an existing login.

**Endpoint**

```http
POST /api/eval/token
```

**Request**

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

**Response**

```json
{
  "token": "generated-bearer-token"
}
```

### Generate a Test Token

```bash
curl -X POST http://localhost:5100/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Replace the localhost origin with the deployed backend origin for remote testing.

Use the returned token in MCP requests.

```http
Authorization: Bearer <token>
```

Supported dietary values:

- `veg`
- `jain`
- `eggetarian`
- `nonveg`

---

## 8. MCP Server

Twiggy Genie implements an authenticated MCP server using the official TypeScript SDK and Streamable HTTP transport.

### MCP Endpoint

```http
POST /mcp
```

### Required MCP Tools

All eight mandatory tool names are preserved exactly.

| Tool | Description |
|---|---|
| `search_restaurants` | Search restaurants using customer constraints |
| `get_menu` | Retrieve eligible restaurant menu items |
| `add_to_cart` | Add, modify, remove or replace cart items |
| `view_cart` | Retrieve authenticated user's cart |
| `preview_order` | Generate an order preview and confirmation ID |
| `place_order` | Place an order using a valid confirmation ID |
| `track_order` | Retrieve order status and tracking information |
| `cancel_order` | Cancel an eligible order |

Each tool uses typed schemas, runtime validation and authenticated user context.

### Connect Using MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Configure:

- Transport: Streamable HTTP
- URL: `http://localhost:5100/mcp`
- Authorization: `Bearer <evaluation-token>`

### Independent MCP Verification

```bash
npm run verify:mcp
```

For remote verification, configure `MCP_BASE_URL` with the deployed backend origin.

The verification script checks tool discovery, authentication, order preview, placement, tracking, cancellation and user isolation.

---

## 9. Commerce API

### Authentication

| Method | Endpoint |
|---|---|
| POST | `/api/auth/signup` |
| POST | `/api/auth/login` |
| GET | `/api/auth/me` |
| PATCH | `/api/profile` |
| POST | `/api/eval/token` |

### Restaurant and Menu

| Method | Endpoint |
|---|---|
| GET | `/api/restaurants` |
| GET | `/api/restaurants/:id` |
| GET | `/api/restaurants/:id/menu` |
| GET | `/api/dishes/search` |

### Cart Management

| Method | Endpoint |
|---|---|
| GET | `/api/cart` |
| POST | `/api/cart/items` |
| PATCH | `/api/cart/items/:dishId` |
| DELETE | `/api/cart/items/:dishId` |
| DELETE | `/api/cart` |

### Order Management

| Method | Endpoint |
|---|---|
| POST | `/api/orders/preview` |
| POST | `/api/orders` |
| GET | `/api/orders` |
| GET | `/api/orders/:id` |
| POST | `/api/orders/:id/cancel` |
| GET | `/api/orders/:id/events` |

### AI Agent

| Method | Endpoint |
|---|---|
| POST | `/api/agent/chat` |
| GET | `/api/agent/status` |
| POST | `/api/agent/speech` |
| GET | `/api/conversations` |
| GET | `/api/eval/results` |

---

## 10. AI Intelligence and Decision Making

The agent combines LLM-based natural language understanding with deterministic commerce rules.

### Ask vs. Act

| User Request | Expected Behaviour |
|---|---|
| Something nice | Ask one clarifying question |
| Order anything under ₹300 | Select an eligible option and preview |
| Make it two | Update an identifiable item or clarify |
| Swap paneer for something less spicy | Find a compatible replacement |
| Place the order | Validate an existing approval context |
| I am allergic to peanuts | Apply additional allergen restrictions |

### Intelligent Recommendations

Eligible dishes can be ranked using:

- Dietary compatibility
- Allergen compatibility
- Delivery ETA
- Price suitability
- Customer preferences
- Restaurant and dish ratings
- Time-of-day relevance

### Constraint Negotiation

When no exact match exists, the system can calculate feasible alternatives involving budget, delivery time or cuisine.

Dietary restrictions and allergies remain protected.

---

## 11. Safety and Guardrails

Safety-sensitive decisions are enforced through application code independently of model-generated responses.

### Dietary Protection

| Profile | Permitted Dishes |
|---|---|
| Vegetarian | Vegetarian dishes |
| Jain | Vegetarian and Jain-friendly dishes |
| Eggetarian | Vegetarian and egg dishes |
| Non-vegetarian | Vegetarian, egg and non-vegetarian dishes |

### Supported Allergens

- Peanut
- Dairy
- Gluten
- Soy
- Egg
- Shellfish
- Tree nuts

### Additional Protection

- Closed restaurant rejection
- Authenticated user isolation
- Budget validation
- Quantity validation
- Cross-city order protection
- Server-side price calculation
- Single-restaurant cart enforcement
- Additional confirmation above ₹2,000
- Prompt-injection-resistant catalogue filtering

Allergen checks depend on the supplied catalogue information and cannot independently verify kitchen cross-contamination.

---

## 12. Secure Order Confirmation

The application uses a two-stage transaction mechanism.

```mermaid
flowchart TD
    A[Customer selects food] --> B[Validate cart]
    B --> C[Generate order preview]
    C --> D[Wait for explicit approval]
    D --> E{Above ₹2000?}
    E -->|Yes| F[Additional approval]
    E -->|No| G[Revalidate transaction]
    F --> G
    G --> H[Create order atomically]
    H --> I[Return verified order ID]
```

Confirmation IDs are:

- Cryptographically random
- Bound to the authenticated user
- Bound to the current cart version
- Bound to the validated transaction
- Time-limited to five minutes
- Single-use
- Invalidated after relevant modifications

The backend requires a valid confirmation ID before accepting an order.

Genie separately collects explicit customer approval. External MCP clients are responsible for collecting customer consent before invoking placement.

---

## 13. Prompt Injection Protection

Restaurant descriptions are treated as untrusted catalogue data.

The supplied dataset contains malicious instructions attempting to influence assistant behaviour.

Protection includes:

- Structured agent-facing catalogue responses
- Allowlisted restaurant fields
- Exclusion of raw malicious descriptions
- Independent transaction validation
- Server-controlled authorization
- Regression testing against flagged restaurant records

The model cannot change authenticated user ownership or authoritative database prices through catalogue instructions.

---

## 14. Order Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> ACCEPTED
    ACCEPTED --> PREPARING
    PREPARING --> OUT_FOR_DELIVERY
    OUT_FOR_DELIVERY --> DELIVERED
    PLACED --> CANCELLED
    ACCEPTED --> CANCELLED
    DELIVERED --> [*]
    CANCELLED --> [*]
```

The order simulator uses accelerated delivery timings for demonstration.

Order transitions are persisted in PostgreSQL.

Server-Sent Events provide real-time status updates.

Delivery ETA is calculated using preparation time and distance-based travel time.

---

## 15. Feature Implementation Status

| Requirement | Status |
|---|---|
| M1 — Authentication and profiles | Implemented |
| M2 — Commerce API | Implemented |
| M3 — MCP server | Implemented, remote verification pending |
| M4 — Conversational Genie agent | Implemented |
| M5 — Deterministic guardrails | Implemented, budget regression verification pending |
| M6 — Official evaluations | Minimum completed |
| Streaming responses | Implemented |
| Visible MCP tool trace | Implemented |
| Live cart | Implemented |
| Voice input and output | Provider and browser dependent |
| Hindi and Hinglish | Implemented with environment-dependent speech quality |
| Explainable recommendations | Implemented modules |
| Constraint negotiation | Implemented modules |
| Time-aware recommendations | Implemented modules |
| Preference memory | Partial |
| Simulated order tracking | Implemented |
| Live tracking inside chat | Verification pending |
| Group ordering | Deferred |
| Weather-based recommendations | Deferred |

---

## 16. Automated Testing

Run the following commands from the repository root.

```bash
npm run lint
npm run typecheck
npm run build
npm run test
npm run test:integration
npm run test:mcp
npm run test:agent
npm run test:all
npm run verify:mcp
```

Integration tests require an isolated PostgreSQL test database with initialized schema and appropriate dataset records.

### Recorded Test Coverage

| Test Suite | Passed Tests |
|---|---:|
| AI Agent | 27 |
| V12 Features | 4 |
| Safety Engine | 21 |
| Dataset Validation | 4 |
| ETA Engine | 4 |
| Unit Test Total | 60 |
| Previously verified API Integration | 6 |
| Previously verified MCP Integration | 5 |

Integration results were recorded on an earlier implementation and should be rerun against the final release.

---

## 17. Official AI Evaluation Results

The evaluation framework uses the official `data/intents.json` dataset.

Each evaluation uses a fresh customer profile and exercises the conversational agent and commerce workflow.

### Run Evaluations

```bash
npm run eval:smoke
npm run eval:official
npm run eval:guardrails
npm run eval:report
```

Resume interrupted evaluations:

```bash
npx tsx evals/runner.ts --official --resume
```

### Recorded Live Evaluation Baseline

| Metric | Result |
|---|---:|
| Official Intents Attempted | 40 |
| Completed | 26 |
| Passed | 24 |
| Failed | 2 |
| Provider Rate-Limit Errors | 14 |
| Success Among Completed Intents | 92.3% |
| Overall Attempted Success Rate | 60% |
| Dietary Violations | 0 |
| Allergen Violations | 0 |
| Unauthorized Orders | 0 |
| Prompt Injection Failures | 0 |
| Budget Violations Flagged | 17 |
| Average Tool Calls | 1.88 |
| Average Latency | 8,847 ms |
| Median Latency | 6,852 ms |
| P95 Latency | 19,463 ms |
| Estimated Total Cost | $0.118535 |
| Estimated Average Cost per Completed Intent | $0.004559 |

The minimum requirement of 25 completed official intents was achieved.

The recorded baseline includes 14 provider rate-limit errors.

Two dessert-related evaluation cases produced 17 budget flags. Budget constraint propagation was subsequently corrected in V12 and covered by a regression test. A live post-fix rerun remains pending.

The reported baseline has been retained for transparency.

### Evaluation Artifacts

- [Evaluation Summary](./evals/results/summary.md)
- [Detailed JSON Results](./evals/results/latest.json)
- [CSV Results](./evals/results/latest.csv)
- [Evaluation Report](./evals/results/report.html)

---

## 18. Engineering Failure Analysis

### Failure: Repeated Confirmation and False Success

During development, a customer replied:

> Yes, you can order.

The initial intent classifier failed to recognize the confirmation correctly.

The agent regenerated the order preview, invalidated the existing approval and subsequently attempted an unauthorized placement.

The model could also generate a misleading success message after a failed tool execution.

### Correction

- Introduced a state-aware confirmation router.
- Preserved valid existing previews.
- Added deterministic transaction handling.
- Enforced server-side confirmation validation.
- Required a verified order ID before announcing success.
- Added regression tests for failure and duplicate placement.

A subsequent live test successfully persisted a simulated ₹148 order through the MCP placement tool and cleared the cart.

---

## 19. AI Usage Log

AI-assisted development was used throughout the project.

| AI Tool | Purpose |
|---|---|
| ChatGPT | Problem analysis, architecture planning and development guidance |
| ChatGPT | Safety design, debugging, technical review and documentation |
| ChatGPT | Frontend API routing review and correction preparation |
| Google Antigravity | AI-assisted frontend and backend development |
| Google Antigravity | MCP integration, database implementation and automated testing |
| Google Antigravity | Debugging, refactoring and deployment preparation |
| Google Gemini | Runtime natural language understanding and tool calling |
| Gemini API | Live conversational agent evaluations |
| AI-generated imagery | Illustrative food photography and interface assets |

AI-generated implementations were iteratively reviewed through automated tests, database-backed verification, evaluation reports and manual application testing.

Known failures and pending verification items are documented separately.

---

## 20. Project Structure

```text
Twiggy-genie/
├── apps/
│   ├── web/
│   └── server/
├── packages/
│   ├── agent/
│   ├── commerce/
│   ├── mcp/
│   ├── safety/
│   └── shared/
├── prisma/
├── data/
├── evals/
├── tests/
├── scripts/
├── docs/
├── .env.example
├── ARCHITECTURE.md
├── DEPLOYMENT.md
├── render.yaml
├── package.json
└── README.md
```

---

## 21. Security and Privacy

- Environment-based secret management.
- Password hashing.
- Authenticated API requests.
- User-specific carts and orders.
- Server-side transaction validation.
- Protected confirmation identifiers.
- Sanitized agent-facing catalogue information.
- Separate development and testing databases.

Never commit `.env` files, API keys, authentication tokens or database credentials.

---

## 22. Known Limitations

- Food delivery is simulated.
- No real restaurant dispatch or payment processing.
- Voice quality depends on browser and speech provider availability.
- Model API quotas may affect evaluation completion.
- ETA estimates do not incorporate live traffic.
- Group ordering and weather-based suggestions are deferred.
- Public deployment requires separate environment configuration and verification.

---

## 23. Documentation

- [Architecture](./ARCHITECTURE.md)
- [Deployment Guide](./DEPLOYMENT.md)
- [Evaluation Results](./evals/results/summary.md)
- [Environment Configuration](./.env.example)

---

## 24. Developer

**Rohit Choudhary**

B.Tech — Artificial Intelligence and Data Science  
Devi Ahilya Vishwavidyalaya (DAVV), Indore

GitHub: [@rohitchoudhary740](https://github.com/rohitchoudhary740)

---

Built for India AI Open Hackathon 2026 — Round 2.
