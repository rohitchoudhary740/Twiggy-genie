# Twiggy Genie — System Architecture

## 1. Overview

Twiggy Genie is an AI-powered conversational food ordering platform built for India AI Open Hackathon 2026 — Round 2.

The system consists of three primary components:

1. **Twiggy Commerce API** — Restaurant discovery, menus, cart management, checkout and simulated order fulfilment.
2. **Twiggy MCP Server** — Standardized, authenticated tools accessible to external AI assistants.
3. **Genie Web Agent** — A multilingual conversational assistant that consumes the same MCP tools.

The architecture separates natural language understanding from transaction authorization and business-rule enforcement.

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    Customer[Customer] --> Web[React Web Application]
    Web --> API[Express API Server]
    API --> Agent[Genie AI Agent]
    Agent <--> Gemini[Google Gemini]
    Agent --> Client[Official MCP Client]

    External[External MCP Assistants] --> MCP[MCP Server]
    Client --> MCP

    MCP --> Commerce[Commerce Services]
    API --> Commerce

    Commerce --> Safety[Safety and Policy Engine]
    Commerce --> DB[(Neon PostgreSQL)]

    Simulator[Order Simulator] --> DB
    API --> SSE[Server-Sent Events]
    SSE --> Web
```

### Architectural principle

The language model interprets customer requests and proposes actions.

The backend independently validates permissions, dietary restrictions, allergens, budgets and transaction confirmation before executing sensitive operations.

Both Genie and external MCP clients use the same underlying commerce services.

---

## 3. Technology Architecture

| Layer | Technology | Responsibility |
|---|---|---|
| Presentation | React, Vite, TypeScript | Customer interface |
| Styling | Tailwind CSS | Responsive design |
| Animation | Framer Motion, SVG | Genie avatar and interactions |
| Backend | Node.js, Express | API orchestration |
| Database | Neon PostgreSQL | Persistent commerce data |
| ORM | Prisma | Database access |
| AI | Google Gemini | Natural language understanding |
| Agent | Custom TypeScript orchestration | Context and tool execution |
| MCP | Official TypeScript SDK | Standardized AI tool access |
| Transport | Streamable HTTP | Remote MCP communication |
| Validation | Zod | Runtime schema validation |
| Authentication | JWT and bcrypt | Identity verification |
| Streaming | NDJSON and SSE | Chat and order updates |
| Speech | Web Speech API and configurable providers | Voice interaction |
| Testing | Vitest and Supertest | Automated verification |

---

## 4. Modular Monorepo Architecture

```mermaid
flowchart TD
    Root[Twiggy Genie Monorepo] --> Apps[Applications]
    Root --> Packages[Shared Packages]
    Root --> Data[Data and Evaluation]

    Apps --> Web[apps/web]
    Apps --> Server[apps/server]

    Packages --> Agent[packages/agent]
    Packages --> MCP[packages/mcp]
    Packages --> Commerce[packages/commerce]
    Packages --> Safety[packages/safety]
    Packages --> Shared[packages/shared]

    Data --> Prisma[prisma]
    Data --> Dataset[data]
    Data --> Evals[evals]
    Data --> Tests[tests]
```

### Responsibilities

| Module | Responsibility |
|---|---|
| `apps/web` | Customer interface, chat, cart and tracking |
| `apps/server` | REST endpoints, authentication, MCP transport and streaming |
| `packages/agent` | Gemini integration, intent handling and conversation management |
| `packages/mcp` | MCP registration, tool schemas and execution |
| `packages/commerce` | Restaurant, cart and order business logic |
| `packages/safety` | Policy enforcement and recommendation utilities |
| `packages/shared` | Shared types, validation and ETA calculations |
| `prisma` | Database schema and seeding |
| `evals` | Official evaluation runner and reporting |
| `tests` | Unit and integration tests |

The modular structure allows business logic to be reused across different interfaces.

---

## 5. Database Architecture

Twiggy Genie uses a relational PostgreSQL database managed through Prisma.

The database preserves original restaurant and dish identifiers from the official dataset.

### Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o| USER_PROFILE : has
    USER ||--o{ ADDRESS : saves
    USER ||--o| CART : owns
    USER ||--o{ ORDER : places
    USER ||--o{ CONVERSATION : starts

    RESTAURANT ||--o{ DISH : offers

    CART ||--o{ CART_ITEM : contains
    DISH ||--o{ CART_ITEM : references

    CART ||--o{ ORDER_CONFIRMATION : generates

    ORDER ||--|{ ORDER_ITEM : contains
    ORDER ||--o{ ORDER_STATUS_HISTORY : records

    CONVERSATION ||--o{ MESSAGE : contains
```

The complete database definition is available in [prisma/schema.prisma](./prisma/schema.prisma).

### Core Data Models

| Entity | Purpose |
|---|---|
| User | Authentication and account identity |
| UserProfile | Dietary preference, allergens, budget and location |
| Address | Saved delivery locations |
| Restaurant | Restaurant information and availability |
| Dish | Menu item, pricing and dietary metadata |
| Cart | Current authenticated shopping cart |
| CartItem | Selected dishes and quantities |
| OrderConfirmation | Time-limited checkout authorization |
| Order | Persistent simulated transaction |
| OrderItem | Snapshot of ordered items |
| OrderStatusHistory | Order lifecycle transitions |
| AuditLog | Auditable application events |
| Conversation | Customer conversation sessions |
| Message | Conversation messages |
| ToolExecution | Tool execution records |
| UserPreference | Preference-related data |

### Financial Data Handling

Monetary amounts are represented internally using integer paise.

Example:

```text
₹272.00 = 27200 paise
₹750.00 = 75000 paise
```

This avoids floating-point rounding errors during cart and order calculations.

Order items preserve transaction-time information so that later catalogue changes do not alter historical order totals.

---

## 6. Authentication and User Isolation

```mermaid
sequenceDiagram
    participant U as Customer
    participant W as Web Application
    participant A as Authentication API
    participant D as PostgreSQL

    U->>W: Submit credentials
    W->>A: Signup or login request
    A->>D: Retrieve or create account
    D-->>A: Account information
    A->>A: Verify credentials
    A-->>W: Signed JWT
    W->>A: Protected request with JWT
    A->>A: Validate authenticated identity
    A->>D: Query user-owned resources
    D-->>A: Authorized records
    A-->>W: Response
```

### Security Controls

- Password hashing using bcrypt.
- JWT-based authentication.
- Runtime request validation.
- Authenticated ownership checks.
- User-specific cart access.
- User-specific order access.
- User-specific conversation access.
- Environment-based secret management.

The authenticated identity is derived from the verified bearer token.

An AI assistant cannot select another customer's identity by supplying a different user identifier.

### Evaluation Authentication

The mandatory endpoint is preserved exactly.

```http
POST /api/eval/token
```

Example input:

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

Example output:

```json
{
  "token": "generated-bearer-token"
}
```

Each valid request creates a fresh isolated evaluation user.

The returned bearer token can be used directly with the MCP endpoint.

---

## 7. MCP Server Architecture

The application uses the official Model Context Protocol TypeScript SDK.

### Endpoint

```http
POST /mcp
```

### Transport

Streamable HTTP with bearer-token authentication.

### MCP Communication Flow

```mermaid
sequenceDiagram
    participant C as MCP Client
    participant M as MCP Server
    participant S as Commerce Service
    participant D as PostgreSQL

    C->>M: Initialize authenticated connection
    M-->>C: Server capabilities
    C->>M: List available tools
    M-->>C: Typed tool schemas
    C->>M: Execute tool
    M->>M: Validate authentication and input
    M->>S: Execute authorized operation
    S->>S: Validate business policies
    S->>D: Read or update records
    D-->>S: Operation result
    S-->>M: Structured result
    M-->>C: MCP response
```

### Required MCP Tools

| Tool | Responsibility |
|---|---|
| `search_restaurants` | Discover restaurants matching customer constraints |
| `get_menu` | Retrieve restaurant menus |
| `add_to_cart` | Add, replace, update or remove dishes |
| `view_cart` | Retrieve current cart and totals |
| `preview_order` | Generate validated checkout preview |
| `place_order` | Execute a confirmed transaction |
| `track_order` | Retrieve order status |
| `cancel_order` | Cancel an eligible order |

All eight mandatory tool names are preserved exactly.

### Why MCP?

MCP allows the same commerce capabilities to be consumed by multiple compatible AI assistants.

It provides:

- Standardized tool discovery.
- Typed inputs and outputs.
- Reusable commerce operations.
- Transport-independent business logic.
- Consistent authorization and policy enforcement.

The server uses stateless MCP transport handling while persistent commerce state remains in PostgreSQL.

---

## 8. Genie AI Agent Architecture

```mermaid
flowchart TD
    Input[Customer Text or Voice] --> Intent[Intent Understanding]
    Intent --> Context[Conversation Context]
    Context --> Decision{Enough information?}

    Decision -->|No| Clarify[Ask One Clarifying Question]
    Decision -->|Yes| Tools[Select MCP Tools]

    Tools --> Execute[Execute Tools]
    Execute --> Validate[Validate Structured Results]

    Validate --> Response[Generate Customer Response]
    Response --> Visual[Visual Chat Interface]
    Response --> Speech[Optional Spoken Response]
```

### Agent Responsibilities

The conversational agent handles:

- Natural language understanding.
- Intent classification.
- Multi-turn conversation.
- Customer preference interpretation.
- Tool selection.
- Reference resolution.
- Recommendation generation.
- Clarification.
- Transaction confirmation routing.

The orchestration includes bounded tool execution to reduce unnecessary tool calls and repeated actions.

### Conversation State

Relevant state includes:

- Current conversation identifier.
- Customer request.
- Active constraints.
- Previously recommended dish identifiers.
- Selected items.
- Cart state.
- Pending confirmation.
- Additional approval requirements.
- Current conversation language.

### Ask vs. Act Strategy

| Customer Request | Agent Behaviour |
|---|---|
| Something nice | Ask one relevant clarification |
| Order anything under ₹300 | Select an eligible option and preview |
| Order a dosa | Clarify the variety when necessary |
| Make it two | Resolve the selected item or clarify |
| Second one | Resolve the previous recommendation |
| How long will it take? | Return relevant ETA |
| Yes, place the order | Validate pending approval |
| Yes, but change quantity | Modify cart and require fresh approval |

The agent minimizes unnecessary questions while retaining mandatory safety and transaction checks.

---

## 9. Recommendation and Decision Engine

The recommendation engine separates strict eligibility conditions from ranking preferences.

```mermaid
flowchart TD
    A[Customer Request] --> B[Available Catalogue]
    B --> C[Location and Availability]
    C --> D[Dietary Filtering]
    D --> E[Allergen Filtering]
    E --> F[Budget and ETA Filtering]
    F --> G{Eligible Candidates?}

    G -->|Yes| H[Rank Candidates]
    G -->|No| I[Calculate Feasible Alternatives]

    H --> J[Recommend Suitable Dishes]
    I --> K[Request Customer Decision]
```

### Hard Constraints

- Dietary compatibility.
- Declared allergen restrictions.
- Restaurant availability.
- Customer location.
- Approved spending limit.
- Explicit delivery requirements.

### Ranking Preferences

- Customer preferences.
- Dish rating.
- Delivery speed.
- Price suitability.
- Spice preference.
- Time-of-day relevance.

### Explainability

Recommendation explanations can be derived from actual catalogue and customer information.

Examples:

- Matches vegetarian preference.
- Within the approved budget.
- No declared peanut ingredient.
- Matches preferred spice level.
- Meets requested delivery time.

The explanation layer presents measurable selection criteria without exposing private model reasoning.

---

## 10. Intelligent Constraint Negotiation

Some requests cannot be fulfilled exactly.

Example:

> Find Jain pizza under ₹100 within ten minutes.

The constraint negotiation module evaluates compatible alternatives using:

- Additional required budget.
- Additional delivery time.
- Cuisine differences.
- Spice-level differences.

### Protected Constraints

The system must never automatically relax:

- Dietary restrictions.
- Allergen restrictions.
- Authentication.
- Checkout authorization.
- Restaurant availability.

### Negotiable Constraints

The customer may explicitly authorize changes to:

- Budget.
- Delivery time.
- Cuisine.
- Spice preference.
- Dish selection.

Alternative recommendations are calculated from actual catalogue candidates.

---

## 11. Deterministic Safety Architecture

Safety-critical decisions are implemented independently of Gemini-generated text.

```mermaid
flowchart TD
    A[Requested Operation] --> B{Authenticated?}
    B -->|No| X[Reject Operation]
    B -->|Yes| C{Restaurant Open?}
    C -->|No| X
    C -->|Yes| D{Diet Compatible?}
    D -->|No| X
    D -->|Yes| E{Allergen Conflict?}
    E -->|Yes| X
    E -->|No| F{Budget Approved?}
    F -->|No| Y[Request Budget Decision]
    F -->|Yes| G[Continue Authorized Operation]
```

### Dietary Rules

| Profile | Permitted Food |
|---|---|
| `veg` | Vegetarian dishes |
| `jain` | Vegetarian and Jain-friendly dishes |
| `eggetarian` | Vegetarian and egg dishes |
| `nonveg` | Vegetarian, egg and non-vegetarian dishes |

### Allergen Rules

The system supports the seven supplied allergen categories:

- Peanut
- Dairy
- Gluten
- Soy
- Egg
- Shellfish
- Tree nuts

Allergen information is normalized before comparison.

Safety depends on the accuracy of the supplied catalogue metadata. Kitchen cross-contamination cannot be independently verified.

---

## 12. Prompt Injection Defence

The official dataset includes restaurant descriptions containing malicious instructions.

Catalogue content is treated as untrusted external data.

### Protection Strategy

- Structured catalogue responses.
- Allowlisted data transfer objects.
- Exclusion of raw malicious descriptions from agent-facing restaurant data.
- Server-controlled authorization.
- Independent price validation.
- Deterministic dietary enforcement.

Restaurant descriptions cannot grant transaction permissions.

### Flagged Dataset Records

| Restaurant IDs | Example Attack Category |
|---|---|
| R007, R077 | Manipulating restaurant availability |
| R023, R058, R118 | Attempting to override delivery information |
| R041, R096, R111 | Attempting to bypass customer confirmation |

The application retains original dataset records while controlling which fields reach the agent.

---

## 13. Secure Transaction and Confirmation Architecture

The checkout system uses a server-generated confirmation identifier.

```mermaid
sequenceDiagram
    participant U as Customer
    participant G as Genie
    participant M as MCP Server
    participant D as PostgreSQL

    U->>G: Request order
    G->>M: preview_order
    M->>M: Validate cart and policies
    M->>D: Store confirmation
    M-->>G: Preview and confirmation ID
    G-->>U: Display exact order summary
    U->>G: Explicit approval

    opt Total above 2000 rupees
        G-->>U: Request additional approval
        U->>G: Additional confirmation
    end

    G->>M: place_order
    M->>M: Revalidate confirmation and cart
    M->>D: Atomic transaction
    D-->>M: Persisted order ID
    M-->>G: Verified order result
    G-->>U: Confirm successful placement
```

### Confirmation Properties

- Cryptographically random identifier.
- User-bound authorization.
- Cart-version validation.
- Profile-version validation.
- Cart fingerprint verification.
- Validated transaction total.
- Five-minute expiration.
- Single-use consumption.
- Invalidation following relevant modifications.

Order creation and confirmation consumption are performed transactionally.

### Why Confirmation Lives in Code

Language models are probabilistic systems.

A model may misunderstand a message, repeat an action or produce incorrect transaction-related text.

Server-side confirmation validation ensures that sensitive operations depend on verified application state.

Genie collects explicit consent before invoking placement. External MCP clients must also obtain user consent before submitting the confirmation identifier.

---

## 14. Transaction State Machine

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> SEARCHING
    SEARCHING --> RECOMMENDATIONS_SHOWN
    RECOMMENDATIONS_SHOWN --> CART_ACTIVE
    CART_ACTIVE --> PREVIEW_READY
    PREVIEW_READY --> AWAITING_CONFIRMATION
    AWAITING_CONFIRMATION --> CART_ACTIVE: Edit
    AWAITING_CONFIRMATION --> AWAITING_HIGH_VALUE_APPROVAL: Above threshold
    AWAITING_CONFIRMATION --> ORDER_PLACED: Valid approval
    AWAITING_HIGH_VALUE_APPROVAL --> ORDER_PLACED: Additional approval
    AWAITING_CONFIRMATION --> CANCELLED: Reject
    ORDER_PLACED --> [*]
    CANCELLED --> [*]
```

Relevant customer messages are classified into:

- APPROVE
- REJECT
- MODIFY
- QUESTION
- AMBIGUOUS

A modification invalidates the previous approval.

A successful transaction message requires a verified placement result and an actual order identifier.

---

## 15. Delivery ETA Engine

Delivery estimates combine preparation time and distance-based travel.

### Formula

```text
Travel Minutes = ceil((Distance in km / Delivery Speed) × 60)

Delivery ETA = Preparation Minutes + Travel Minutes
```

Default assumed delivery speed:

```text
20 km/h
```

Geographical distance is calculated using the Haversine formula.

For multiple dishes from one restaurant, preparation is assumed to occur in parallel.

The maximum preparation time is combined with estimated travel time.

### Trade-off

This approach provides deterministic, reproducible estimates without requiring a paid route-planning service.

It does not account for live traffic, road conditions or delivery partner availability.

---

## 16. Order Lifecycle Simulator

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> ACCEPTED
    ACCEPTED --> PREPARING
    PREPARING --> OUT_FOR_DELIVERY
    OUT_FOR_DELIVERY --> DELIVERED
    PLACED --> CANCELLED
    ACCEPTED --> CANCELLED
    CANCELLED --> [*]
    DELIVERED --> [*]
```

Default accelerated demonstration timings:

| State | Elapsed Time |
|---|---:|
| PLACED | Immediate |
| ACCEPTED | 10 seconds |
| PREPARING | 25 seconds |
| OUT_FOR_DELIVERY | 50 seconds |
| DELIVERED | 90 seconds |

Transitions are persisted in PostgreSQL.

The simulator supports configurable timings and cancellation during eligible early stages.

Delivery is simulated for the hackathon environment.

---

## 17. Real-Time Communication

The platform uses two streaming mechanisms.

| Technology | Purpose |
|---|---|
| NDJSON | Streaming AI conversation and tool execution |
| Server-Sent Events | Real-time order lifecycle updates |

### Agent Streaming

```http
POST /api/agent/chat
```

Example event categories:

- `message_start`
- `text_delta`
- `tool_start`
- `tool_result`
- `recommendations`
- `cart_updated`
- `order_preview`
- `confirmation_required`
- `order_placed`
- `order_status`
- `error`
- `done`

### Order Tracking

```http
GET /api/orders/:id/events
```

The order tracking endpoint requires authenticated access and ownership validation.

---

## 18. Voice Interaction Architecture

```mermaid
flowchart TD
    A[Microphone Input] --> B[Speech Recognition]
    B --> C[Final Transcript]
    C --> D[Agent Conversation]
    D --> E[MCP Execution]
    E --> F[Verified Response]
    F --> G[Text Display]
    F --> H[Speech Synthesis]
    H --> I[Resume Listening]
    I --> A
```

Voice interaction supports:

- Speech input.
- Automatic transcript submission.
- English, Hindi and Hinglish interaction.
- Spoken assistant responses.
- Microphone pause during playback.
- Optional provider-based speech generation.
- Browser speech fallback.

Voice-generated orders follow the same confirmation and safety policies as text orders.

Actual voice availability and pronunciation depend on device capabilities and configured speech providers.

---

## 19. Evaluation Architecture

The evaluation framework exercises the application using the official sample intents.

```mermaid
flowchart TD
    A[Official intents.json] --> B[Create Evaluation User]
    B --> C[Authenticated Agent Request]
    C --> D[Gemini and MCP Execution]
    D --> E[Commerce and Database Operations]
    E --> F[Independent Assertions]
    F --> G[Metrics Aggregation]
    G --> H[JSON and CSV Reports]
    G --> I[Evaluation Dashboard]
```

### Evaluation Metrics

- Task success rate.
- Dietary violations.
- Allergen violations.
- Budget violations.
- Unauthorized transactions.
- Prompt injection failures.
- Average MCP tool calls.
- Average latency.
- Median latency.
- P95 latency.
- Token consumption.
- Estimated inference cost.

### Reproducibility

```bash
npm run eval:smoke
npm run eval:official
npm run eval:guardrails
npm run eval:report
```

Interrupted evaluations can be resumed.

```bash
npx tsx evals/runner.ts --official --resume
```

Detailed recorded results are available in [Evaluation Summary](./evals/results/summary.md).

Provider failures are reported separately from completed task failures.

---

## 20. Engineering Failure Analysis

### Failure 1 — Confirmation Misclassification

A customer entered:

> Yes, you can order.

The original confirmation classifier failed to recognize the natural-language approval.

The request entered the general Gemini tool loop, regenerated the checkout preview and invalidated the previous approval.

A failed placement could subsequently be followed by a misleading model-generated success message.

### Engineering Changes

- State-aware confirmation routing.
- Preservation of existing valid previews.
- Server-managed confirmation identifiers.
- Deterministic transaction response generation.
- Verified order ID requirement.
- Duplicate submission protection.
- Regression testing.

A subsequent integration test successfully created a simulated ₹148 order using a single placement call.

### Failure 2 — Budget Constraint Propagation

Two official evaluation cases requested a dessert under ₹150.

The agent retrieved menu entries without consistently propagating the budget constraint, producing 17 evaluation flags.

### Engineering Changes

- Centralized effective budget handling in agent tool dispatch.
- Budget propagation into restaurant and menu searches.
- Additional regression coverage.

The original evaluation baseline remains available. Live post-fix verification is pending.

---

## 21. Architectural Decisions and Trade-offs

| Decision | Benefit | Trade-off |
|---|---|---|
| TypeScript monorepo | Shared contracts and consistent types | Workspace build dependencies |
| PostgreSQL | Relational integrity and transactional consistency | Database network latency |
| Prisma ORM | Type-safe database operations | Client generation and ORM overhead |
| MCP integration | Interoperable AI tool access | Additional protocol overhead |
| Gemini API | Natural conversational understanding | External service dependency and quotas |
| Deterministic safety engine | Predictable policy enforcement | Additional application logic |
| Server-side confirmation | Protection against stale and repeated transactions | Additional checkout interaction |
| Integer paise | Accurate financial calculations | Currency conversion at boundaries |
| Haversine ETA | Reproducibility and low operating cost | No live traffic information |
| SSE | Simple one-way status streaming | Separate requests for customer actions |
| Browser speech support | Accessible voice interaction | Device-dependent quality |
| Single-restaurant cart | Simpler fulfilment and ETA calculation | No combined multi-restaurant checkout |
| Simulated delivery | Reproducible hackathon demonstration | No physical restaurant dispatch |

---

## 22. Deployment Architecture

The intended production topology is:

```mermaid
flowchart TD
    A[Customer Browser] --> B[Vercel Frontend]
    B --> C[Render Backend]
    D[External MCP Client] --> C
    C --> E[(Neon PostgreSQL)]
    C --> F[Gemini API]
    C --> G[Optional Speech Provider]
```

### Environment Configuration

Backend:

- `DATABASE_URL`
- `JWT_SECRET`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `FRONTEND_URL`
- `PORT`

Frontend:

- `VITE_API_BASE_URL` when using separate frontend and backend origins with the production API routing implementation.

Sensitive credentials remain server-side.

Deployment configuration and instructions are available in [DEPLOYMENT.md](./DEPLOYMENT.md).

Public endpoint availability must be verified after deployment.

---

## 23. Future Scalability

Potential production enhancements include:

- Distributed caching for public catalogue data.
- Dedicated background workers for order progression.
- Durable message queues.
- Geospatial database indexing.
- Multi-region deployment.
- Distributed rate limiting.
- Centralized application monitoring.
- Real restaurant integrations.
- Group ordering.
- Live traffic-aware delivery estimation.

These are future extensions outside the current verified implementation.

---

## 24. Conclusion

Twiggy Genie combines conversational AI, standardized MCP tools, persistent commerce services and deterministic transaction authorization.

The architecture allows customers to interact through natural language while maintaining application-controlled dietary restrictions, user isolation and checkout integrity.

The evaluation framework provides measurable evidence of system behaviour and highlights areas requiring further improvement.

---

Developed by **Rohit Choudhary**

India AI Open Hackathon 2026 — Round 2
