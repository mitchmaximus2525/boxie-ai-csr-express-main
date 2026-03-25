# Boxie AI CSR — Zoho Desk Extension Guide

## Table of Contents

1. [Overview](#overview)
2. [Architecture Diagram](#architecture-diagram)
3. [System Components](#system-components)
4. [Extension Widget — Feature Reference](#extension-widget--feature-reference)
5. [API Endpoint Reference](#api-endpoint-reference)
6. [Resilience & Performance](#resilience--performance)
7. [Security Model](#security-model)
8. [Data Flow Walkthrough](#data-flow-walkthrough)
9. [Deployment Topology](#deployment-topology)
10. [Future Roadmap — Suggested Features](#future-roadmap--suggested-features)

---

## Overview

**Boxie AI CSR** (Customer Service Representative) is a private Zoho Desk extension that embeds an AI-powered assistant directly inside the Zoho Desk agent interface. When a support agent opens a ticket, Boxie appears in the right-hand sidebar and provides:

- **One-click ticket summarisation** with sentiment analysis and next-step recommendations
- **AI-drafted email responses** in multiple tones (professional, friendly, urgent)
- **Resolution suggestions** based on ticket context and conversation history
- **Knowledge Base search** with inline article viewing

The AI engine is **Claude by Anthropic** (claude-sonnet-4-20250514), invoked through a REST API layer hosted on **Zoho Catalyst AppSail**. All Zoho Desk data is fetched in real time via the Zoho Desk REST API with automatic OAuth token refresh.

### Key Facts

| Attribute | Value |
|---|---|
| Extension Type | Zoho Desk — Private (Sigma) |
| Widget Location | `desk.ticket.detail.rightpanel` |
| Backend Runtime | Node.js 18 on Zoho Catalyst AppSail |
| AI Model | Claude claude-sonnet-4-20250514 (Anthropic) |
| Language | TypeScript (ESM) compiled to JavaScript |
| Auth | API key (query param or header) |
| Zoho Auth | OAuth2 with automatic refresh token rotation |

---

## Architecture Diagram

```mermaid
flowchart TB
    subgraph ZohoDesk["Zoho Desk (Browser)"]
        Agent["👤 Support Agent"]
        TicketView["Ticket Detail View"]
        Widget["Boxie AI CSR Widget<br/><i>desk.ticket.detail.rightpanel</i>"]
    end

    subgraph Sigma["Zoho Sigma"]
        ExtReg["Extension Registry<br/><i>Private Extension</i>"]
    end

    subgraph Catalyst["Zoho Catalyst AppSail"]
        subgraph Express["Express.js API Server"]
            MW["Middleware Stack<br/>• Helmet (Security Headers)<br/>• CORS (Zoho Origins)<br/>• Rate Limiter (60 req/min)<br/>• Request ID<br/>• Auth (API Key)"]

            subgraph Routes["Route Handlers"]
                RT["Tickets<br/>/api/tickets"]
                RC["Contacts<br/>/api/contacts"]
                RK["KB Articles<br/>/api/kb"]
                RA["AI Endpoints<br/>/api/ai"]
                RH["Health Check<br/>/health"]
            end

            subgraph Services["Service Layer"]
                DeskClient["ZohoDeskClient<br/>• searchTickets()<br/>• getTicket()<br/>• getTicketThread()"]
                KBClient["ZohoKBClient<br/>• searchArticles()<br/>• getArticle()"]
                AISvc["AIService<br/>• generateResponse()<br/>• summarize()<br/>• suggestResolution()"]
                TokenMgr["ZohoTokenManager<br/>• Auto-refresh OAuth<br/>• Concurrent-safe"]
            end

            subgraph Resilience["Resilience Layer"]
                CB["Circuit Breakers<br/>CLOSED → OPEN → HALF_OPEN"]
                Cache["In-Memory Cache<br/>TTL: 5m–60m per type"]
            end
        end
    end

    subgraph External["External Services"]
        ZohoAPI["Zoho Desk REST API<br/>desk.zoho.com/api/v1"]
        ZohoKB["Zoho KB API<br/>desk.zoho.com/api/v1"]
        Claude["Anthropic Claude API<br/>api.anthropic.com"]
    end

    Agent -->|"Opens ticket"| TicketView
    TicketView -->|"Loads iframe"| Widget
    ExtReg -.->|"Registers widget"| TicketView
    Widget -->|"HTTPS + API Key"| MW
    MW --> Routes
    RT --> DeskClient
    RC --> DeskClient
    RK --> KBClient
    RA --> DeskClient
    RA --> KBClient
    RA --> AISvc
    DeskClient --> CB
    KBClient --> CB
    CB --> Cache
    DeskClient --> TokenMgr
    KBClient --> TokenMgr
    TokenMgr -->|"OAuth2 refresh"| ZohoAPI
    CB -->|"Tickets & Threads"| ZohoAPI
    CB -->|"Articles"| ZohoKB
    AISvc -->|"Prompt + Context"| Claude
    Claude -->|"AI Response"| AISvc

    style ZohoDesk fill:#e8f0fe,stroke:#1a73e8,color:#000
    style Catalyst fill:#e6f4ea,stroke:#0d904f,color:#000
    style External fill:#fef7e0,stroke:#e37400,color:#000
    style Sigma fill:#f3e8fd,stroke:#7c3aed,color:#000
```

### Simplified Request Flow

```mermaid
sequenceDiagram
    participant A as Agent (Browser)
    participant W as Widget (iframe)
    participant E as Express API
    participant CB as Circuit Breaker
    participant Z as Zoho Desk API
    participant C as Claude (Anthropic)

    A->>W: Click "Summarise Ticket"
    W->>E: POST /api/ai/tickets/123/summarize
    E->>E: Auth check (API key)
    E->>E: Rate limit check

    par Fetch ticket data
        E->>CB: getTicket(123)
        CB->>Z: GET /tickets/123
        Z-->>CB: Ticket details
        CB-->>E: (cached 5 min)
    and Fetch threads
        E->>CB: getTicketThread(123)
        CB->>Z: GET /tickets/123/threads
        Z-->>CB: Conversation threads
        CB-->>E: (cached 5 min)
    end

    E->>C: System prompt + ticket context
    C-->>E: JSON {summary, sentiment, nextSteps}
    E-->>W: {success: true, data: {...}}
    W->>W: Render summary cards
    W-->>A: Display results
```

---

## System Components

### 1. Zoho Desk Extension Widget (`sigma/app/index.html`)

A single-file HTML/CSS/JS widget loaded inside a Zoho Desk iframe. It uses the **Zoho Embedded App SDK v1.2** to receive ticket context from Desk and renders a 4-tab interface.

**SDK Integration:**

- Initialises via `ZOHO.embeddedApp.init()`
- Listens for `ticket.loaded` events (triggers when agent navigates to a new ticket)
- Calls `ZOHO.embeddedApp.get('ticket')` for immediate ticket context
- Falls back to `?ticketId=` URL parameter for standalone testing

### 2. Express.js API Server (`src/app.ts`)

The API gateway that receives requests from the widget and orchestrates calls to Zoho and Claude.

**Middleware stack (in order):**

1. **Helmet** — Security headers (CSP relaxed for widget embedding)
2. **CORS** — Allows `*.zoho.com`, `*.zohodesk.com`, `localhost`
3. **Body parser** — JSON request bodies
4. **Static files** — Serves `/widget` path (standalone widget)
5. **Pino HTTP** — Structured request logging
6. **Request ID** — Unique ID on every request for tracing
7. **Auth** — API key validation (query param `?key=` or header `X-API-Key`)
8. **Rate limiter** — 60 requests/minute per client

### 3. Zoho Desk Client (`src/services/zohoDeskClient.ts`)

Wraps the Zoho Desk REST API v1 with:

- **Automatic OAuth token injection** via request interceptor
- **Circuit breaker protection** — stops calling Zoho if it's down
- **TTL caching** — tickets (5 min), threads (5 min), search (10 min)
- **Structured error handling** with retry-safe error classification

**Methods:**

| Method | Description |
|---|---|
| `searchTickets(query, status?, limit?)` | Full-text ticket search via `_all` parameter |
| `getTicket(ticketId)` | Fetch single ticket by ID |
| `getTicketDetails(ticketId)` | Alias for `getTicket` |
| `getTicketThread(ticketId, limit?)` | Fetch conversation threads |
| `getContact(contactId)` | Fetch contact details |

### 4. Zoho KB Client (`src/services/zohoKBClient.ts`)

Knowledge Base article retrieval with a **client-side filtering workaround** — Zoho's `/articles/search` endpoint does not accept text query parameters, so Boxie fetches all articles and filters by title/excerpt match.

**Methods:**

| Method | Description |
|---|---|
| `searchArticles(query, limit?)` | Fetch all articles, filter client-side |
| `getArticle(articleId)` | Fetch full article with HTML body |

### 5. AI Service (`src/services/aiService.ts`)

The Claude integration layer. Each method constructs a structured prompt from ticket data and parses Claude's JSON response.

**Methods:**

| Method | Claude Prompt Strategy | Output |
|---|---|---|
| `generateResponse(opts)` | System: "you are a senior CSR for Wine Shipping" + tone instruction. User: full ticket context + "Write a response email." | Email draft + agent next steps + referenced KB articles |
| `summarize(opts)` | System: "you are a ticket analyst." User: ticket context + "Return JSON with summary, sentiment, category, resolution time, next steps." | Structured summary with insights |
| `suggestResolution(opts)` | System: "you are a resolution advisor." User: ticket context + "Suggest resolution approach as JSON." | Analysis + step-by-step resolution plan |

**Context building:** All methods use `buildTicketContext()` which assembles:

- Ticket metadata (ID, subject, status, priority, channel, description)
- Last 10 conversation messages (direction-labelled: CUSTOMER / AGENT)
- Relevant KB article titles and excerpts (when available)

### 6. OAuth Token Manager (`src/services/zohoTokenManager.ts`)

Manages the Zoho OAuth2 lifecycle:

- **Auto-refresh** — refreshes access token before expiry (2-minute safety margin)
- **Concurrent-safe** — coalesces simultaneous refresh requests into one HTTP call
- **Dual mode** — supports refresh-token mode (production) and static-token mode (development)

### 7. Circuit Breaker (`src/utils/circuitBreaker.ts`)

Three-state circuit breaker protecting all external API calls:

| State | Behaviour |
|---|---|
| **CLOSED** | Normal — requests pass through. Failures counted in rolling window. |
| **OPEN** | Too many failures (≥5 in 60s) — all requests rejected immediately. |
| **HALF_OPEN** | Recovery timeout elapsed — allows test requests. 2 successes → CLOSED. |

Separate instances for Zoho Desk API and Zoho KB API.

### 8. Cache Manager (`src/utils/cache.ts`)

In-memory TTL cache using `node-cache`:

| Data Type | TTL | Rationale |
|---|---|---|
| Ticket details | 5 min | Tickets change frequently |
| Ticket threads | 5 min | New messages arrive regularly |
| Search results | 10 min | Acceptable staleness for search |
| Contacts | 15 min | Contacts rarely change |
| KB articles | 60 min | Articles change infrequently |

Estimated **60–70% reduction** in outbound Zoho API calls during normal usage.

---

## Extension Widget — Feature Reference

### Tab 1: Summary

| Element | Description |
|---|---|
| **Summarise Ticket** button | Triggers `POST /api/ai/tickets/:id/summarize` |
| Summary card | Plain-text AI-generated summary of the ticket and its conversation |
| Insights card | Sentiment (color-coded), predicted category, estimated resolution time |
| Next Steps card | Ordered list of recommended agent actions |
| Refresh button | Re-run the analysis |

### Tab 2: Respond

| Element | Description |
|---|---|
| Tone selector | Three chip toggles: Professional (default), Friendly, Urgent |
| **Draft Response** button | Triggers `POST /api/ai/tickets/:id/generate-response` |
| Response box | Scrollable pre-formatted email draft |
| Agent Notes card | Internal-only next steps for the agent |
| Referenced KB Articles | List of articles Claude referenced in the draft |
| **Copy Draft** button | Copies response text to clipboard |
| **Regenerate** button | Re-runs with same tone |

### Tab 3: Resolve

| Element | Description |
|---|---|
| **Suggest Resolution** button | Triggers `GET /api/ai/tickets/:id/similar-resolved` |
| Analysis card | 2–3 sentence issue analysis |
| Suggested Resolution card | Step-by-step resolution plan |
| **Re-analyse** button | Re-runs the analysis |

### Tab 4: KB (Knowledge Base)

| Element | Description |
|---|---|
| Search bar | Text input + Search button (Enter key supported) |
| Auto-fill | If empty and ticket is loaded, auto-fills ticket subject as search term |
| Article list | Title (clickable) + excerpt preview |
| Article viewer | Full article content with "Back to results" navigation |

### Common UI Elements

- **Header** — Blue bar with Boxie logo, title, and green/red status dot (API connectivity)
- **Ticket banner** — Ticket number, subject, status/priority/channel badges
- **Skeleton loaders** — Animated placeholders during API calls
- **Toast notifications** — Success (green) and error (red) slide-up messages
- **Error states** — Inline error message with Retry button on every panel

---

## API Endpoint Reference

All endpoints require authentication via `?key=<API_KEY>` query parameter or `X-API-Key` header.

### Ticket Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/tickets` | Search tickets. Query params: `search`, `status`, `priority`, `limit`, `offset` |
| `GET` | `/api/tickets/:id` | Get ticket details by ID |
| `GET` | `/api/tickets/:id/threads` | Get conversation threads for a ticket |

### AI Endpoints

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/api/ai/tickets/:id/generate-response` | `{tone?, includeReferences?}` | Generate AI email draft |
| `POST` | `/api/ai/tickets/:id/summarize` | `{includeNextSteps?, maxLength?}` | Summarise ticket with insights |
| `GET` | `/api/ai/tickets/:id/similar-resolved` | — | Get resolution suggestions |

### Contact Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/contacts/:id` | Get contact details by ID |

### Knowledge Base Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/kb/articles` | Search KB articles. Query param: `search` |
| `GET` | `/api/kb/articles/:id` | Get full article content |

### System Endpoints (No Auth)

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check with circuit breaker states |
| `GET` | `/api` | API documentation / capabilities listing |

---

## Resilience & Performance

### Circuit Breaker Configuration

```
Failure Threshold:  5 failures within 60-second rolling window
Recovery Timeout:   60 seconds in OPEN state before trying HALF_OPEN
Success Threshold:  2 consecutive successes in HALF_OPEN to close
Instances:          2 (Zoho Desk API, Zoho KB API)
```

### Caching Strategy

- **Cache-aside pattern** — check cache → miss → fetch from API → store in cache
- **Namespace keys** — `ticket:123`, `kb:search:shipping`, etc.
- **Automatic eviction** — `node-cache` cleanup every 60 seconds
- **No stale-while-revalidate** — cache misses always fetch fresh data

### Rate Limiting

- **60 requests/minute** per client (configurable)
- Returns `429 Too Many Requests` with `Retry-After` header

---

## Security Model

| Layer | Mechanism |
|---|---|
| **Transport** | HTTPS only (enforced by Catalyst AppSail) |
| **API Authentication** | API key validated on every protected route |
| **CORS** | Restricted to `*.zoho.com`, `*.zohodesk.com`, `localhost` |
| **CSP** | Whitelisted domains in Sigma `plugin-manifest.json` |
| **Security Headers** | Helmet.js (X-Frame-Options, etc.) |
| **Input Validation** | Zod schemas on all request bodies |
| **Token Security** | OAuth tokens refreshed automatically, never exposed to client |
| **Error Sanitisation** | Internal errors never leak stack traces to client |

---

## Data Flow Walkthrough

### Example: Agent clicks "Summarise Ticket"

1. **Widget** reads `currentTicketId` (set by Zoho SDK `ticket.loaded` event)
2. Widget calls `POST /api/ai/tickets/12345/summarize` with API key
3. **Express** validates API key → passes rate limiter → routes to AI handler
4. **AI route** fires two parallel requests:
   - `deskClient.getTicketDetails("12345")` → circuit breaker → cache check → Zoho API
   - `deskClient.getTicketThread("12345")` → circuit breaker → cache check → Zoho API
5. **AI route** calls `aiService.summarize({ticket, threads})`
6. **AIService** constructs prompt with `buildTicketContext()` and sends to Claude
7. **Claude** returns JSON: `{summary, sentiment, predictedCategory, estimatedResolutionTime, nextSteps}`
8. **AIService** parses response (with fallback for malformed JSON)
9. **Express** returns `{success: true, data: {...}}` to widget
10. **Widget** renders Summary card, Insights card, and Next Steps card

---

## Deployment Topology

```
┌─────────────────────────────────────────────────────────┐
│                    Zoho Desk (Browser)                   │
│                                                         │
│   ┌─────────────────────────────────────────────────┐   │
│   │  Ticket Detail View                             │   │
│   │  ┌──────────┐  ┌───────────────────────────┐   │   │
│   │  │ Ticket   │  │ Boxie AI CSR (iframe)     │   │   │
│   │  │ Content  │  │                           │   │   │
│   │  │          │  │ [Summary|Respond|Resolve|KB]│  │   │
│   │  │          │  │                           │   │   │
│   │  └──────────┘  └──────────┬────────────────┘   │   │
│   └───────────────────────────┼─────────────────────┘   │
└───────────────────────────────┼─────────────────────────┘
                                │ HTTPS
                                ▼
┌───────────────────────────────────────────────────────────┐
│              Zoho Catalyst AppSail (Node.js 18)           │
│                                                           │
│   Express.js API                                          │
│   ├── /health             (public)                        │
│   ├── /api                (public)                        │
│   ├── /widget/*           (public, static files)          │
│   ├── /api/tickets/*      (auth + rate limit)             │
│   ├── /api/ai/*           (auth + rate limit)             │
│   ├── /api/contacts/*     (auth + rate limit)             │
│   ├── /api/kb/*           (auth + rate limit)             │
│   └── /api/docs/*         (auth + rate limit)             │
│                                                           │
│   Services: ZohoDeskClient, ZohoKBClient, AIService       │
│   Resilience: CircuitBreaker × 2, CacheManager            │
│   Auth: ZohoTokenManager (OAuth2 auto-refresh)            │
└──────────────┬────────────────────────┬───────────────────┘
               │                        │
               ▼                        ▼
   ┌───────────────────┐    ┌───────────────────────┐
   │  Zoho Desk API    │    │  Anthropic Claude API │
   │  desk.zoho.com    │    │  api.anthropic.com    │
   │                   │    │                       │
   │  • Tickets        │    │  • Messages           │
   │  • Threads        │    │  • claude-sonnet-4-20250514      │
   │  • Contacts       │    │  • max_tokens: 1024   │
   │  • KB Articles    │    │                       │
   └───────────────────┘    └───────────────────────┘
```

---

## Future Roadmap — Suggested Features

### Version 2.0 — Enhanced Agent Productivity

#### 1. Auto-Reply Insertion

**Priority: High** | Complexity: Medium

Instead of "Copy Draft → Paste into Desk reply box", use `ZOHO.embeddedApp.invoke('ROUTE_TO', {...})` or the Desk API to **insert the AI-drafted response directly into the reply editor**. This eliminates a manual step and reduces response time.

#### 2. Ticket Auto-Tagging

**Priority: High** | Complexity: Low

Use the summarisation model's `predictedCategory` output to **automatically apply tags or update custom fields** on the ticket via the Zoho Desk API (requires `Desk.tickets.UPDATE` scope). This creates structured data for reporting without manual agent effort.

#### 3. Canned Response Matching

**Priority: Medium** | Complexity: Medium

Before generating a full AI response, search the organisation's **Zoho Desk Canned Responses** for a match. If a high-confidence match exists, present it as a "Quick Reply" option alongside the AI draft. This reduces Claude API costs and improves consistency.

#### 4. Multi-Language Support

**Priority: Medium** | Complexity: Low

Detect the customer's language from the ticket/thread content and instruct Claude to **generate responses in the same language**. The widget UI already supports locale via Sigma's `translations/` folder — extend to support Spanish, French, etc.

#### 5. Conversation Tone Alerts

**Priority: Medium** | Complexity: Low

Run sentiment analysis automatically when a ticket loads. If sentiment is `frustrated` or `negative`, show a **red alert banner** at the top of the widget before the agent reads anything. This primes agents to handle the interaction with extra care.

---

### Version 3.0 — Intelligence & Analytics

#### 6. Agent Performance Dashboard

**Priority: High** | Complexity: High

Track which AI suggestions agents accept, modify, or reject. Build a **feedback loop** that:

- Shows acceptance rate per agent
- Identifies which types of tickets benefit most from AI
- Feeds back into prompt engineering for higher-quality suggestions

Requires a persistent data store (Catalyst Data Store or external DB).

#### 7. Proactive Escalation Detection

**Priority: High** | Complexity: Medium

Analyse the ticket timeline and customer sentiment trajectory. If the situation is **deteriorating** (multiple frustrated messages, SLA breach approaching), automatically surface an "Escalation Recommended" alert with a one-click escalation button that assigns the ticket to a senior agent.

#### 8. RAG with Historical Tickets

**Priority: High** | Complexity: High

Build a **vector store** (e.g., Pinecone, Qdrant, or Catalyst Data Store with embeddings) of resolved tickets. When a new ticket comes in, retrieve the top 3–5 semantically similar resolved tickets and feed them into Claude's context. This dramatically improves resolution suggestions with real organisational history rather than general knowledge.

#### 9. SLA Countdown & Risk Scoring

**Priority: Medium** | Complexity: Medium

Fetch the ticket's SLA policy from Zoho Desk and display a **live countdown timer** in the widget. Combine with AI analysis to compute a "risk score" — tickets approaching SLA breach with negative sentiment get flagged as highest priority.

#### 10. Bulk Ticket Triage

**Priority: Medium** | Complexity: High

Add a **queue view** (separate Sigma widget location or top-bar widget) that lets agents see a prioritised list of unassigned tickets with AI-generated one-line summaries. Agents can quickly scan and claim tickets that match their expertise.

---

### Version 4.0 — Automation & Integration

#### 11. Workflow Automation Triggers

**Priority: High** | Complexity: Medium

Integrate with **Zoho Desk Automations** (webhooks) so that Boxie can:

- Auto-summarise every new ticket on creation (store as internal note)
- Auto-categorise and tag tickets based on AI analysis
- Trigger escalation workflows when risk score exceeds threshold

#### 12. Zoho CRM Contact Enrichment

**Priority: Medium** | Complexity: Medium

When viewing a ticket, pull the contact's **Zoho CRM record** (deals, account history, lifetime value) and include it in the AI context. This enables Claude to generate responses that are aware of the customer's business relationship and value tier.

#### 13. Internal Notes & Follow-Up Scheduling

**Priority: Medium** | Complexity: Low

Add a "Save as Internal Note" button that posts the AI summary directly to the ticket as a **private note** via the Desk API. Add a "Schedule Follow-Up" button that creates a Zoho Calendar event or Desk task.

#### 14. Voice/Call Transcript Integration

**Priority: Low** | Complexity: High

If agents handle phone calls through Zoho Desk, integrate with call recording/transcription services. Feed call transcripts into Claude for summarisation, enabling the same AI analysis for phone-based tickets.

#### 15. Custom Knowledge Sources

**Priority: Medium** | Complexity: Medium

Beyond Zoho KB articles, allow configuring additional knowledge sources:

- **SharePoint/Google Drive** documents
- **Confluence** pages
- **Internal wikis**
- **PDF policy documents** (parsed and embedded)

These would be indexed into the RAG vector store for richer context in AI responses.

---

### Implementation Priority Matrix

| Feature | Impact | Effort | Priority |
|---|---|---|---|
| Auto-Reply Insertion | ⬆️ High | Medium | **v2.0 — Do First** |
| Ticket Auto-Tagging | ⬆️ High | Low | **v2.0 — Do First** |
| Canned Response Matching | ⬆️ Medium | Medium | **v2.0 — Do Second** |
| Multi-Language Support | ⬆️ Medium | Low | **v2.0 — Do Second** |
| Conversation Tone Alerts | ⬆️ Medium | Low | **v2.0 — Quick Win** |
| Agent Performance Dashboard | ⬆️ High | High | **v3.0 — Plan Early** |
| Proactive Escalation Detection | ⬆️ High | Medium | **v3.0 — Plan Early** |
| RAG with Historical Tickets | ⬆️ High | High | **v3.0 — Strategic** |
| SLA Countdown & Risk Scoring | ⬆️ Medium | Medium | **v3.0 — Nice to Have** |
| Bulk Ticket Triage | ⬆️ Medium | High | **v3.0 — Nice to Have** |
| Workflow Automation Triggers | ⬆️ High | Medium | **v4.0** |
| Zoho CRM Contact Enrichment | ⬆️ Medium | Medium | **v4.0** |
| Internal Notes & Follow-Up | ⬆️ Medium | Low | **v4.0 — Quick Win** |
| Voice Transcript Integration | ⬆️ Low | High | **v4.0 — Exploratory** |
| Custom Knowledge Sources | ⬆️ Medium | Medium | **v4.0** |

---

## Appendix: File Reference

| File | Purpose |
|---|---|
| `sigma/plugin-manifest.json` | Zoho Sigma extension manifest |
| `sigma/app/index.html` | Widget UI (HTML/CSS/JS, 574 lines) |
| `sigma/app/translations/en.json` | English locale strings |
| `sigma/resources.json` | Sigma resource declaration |
| `src/app.ts` | Express app factory with middleware stack |
| `src/index.ts` | Server entry point |
| `src/config.ts` | Environment variable configuration |
| `src/routes/tickets.ts` | Ticket CRUD endpoints |
| `src/routes/ai.ts` | AI/RAG endpoints (Claude) |
| `src/routes/contacts.ts` | Contact endpoints |
| `src/routes/kb.ts` | Knowledge Base endpoints |
| `src/routes/docs.ts` | Internal docs endpoints |
| `src/services/aiService.ts` | Claude AI integration (291 lines) |
| `src/services/zohoDeskClient.ts` | Zoho Desk API client (287 lines) |
| `src/services/zohoKBClient.ts` | Zoho KB API client (174 lines) |
| `src/services/zohoTokenManager.ts` | OAuth2 token lifecycle |
| `src/middleware/auth.ts` | API key authentication |
| `src/middleware/rateLimit.ts` | Rate limiting |
| `src/middleware/errorHandler.ts` | Global error handler |
| `src/middleware/requestId.ts` | Request ID injection |
| `src/utils/circuitBreaker.ts` | 3-state circuit breaker (259 lines) |
| `src/utils/cache.ts` | In-memory TTL cache |

---

*Document generated: February 25, 2026*
*Boxie AI CSR v1.0.0 — Wine Shipping, Inc.*
