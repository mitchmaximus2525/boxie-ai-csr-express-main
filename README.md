# Boxie AI CSR - Express REST API

CSR Copilot with Zoho Desk Integration and AI-Powered Features

[![Node.js](https://img.shields.io/badge/Node.js-22%2B-brightgreen?logo=node.js)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7%2B-blue?logo=typescript)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

## Overview

Pure REST API (no MCP) providing intelligent customer service representative assistance with:

- Zoho Desk ticket management integration
- AI response generation using Anthropic
- AI-powered ticket analysis and similarity matching
- Knowledge base and internal documentation search

## Quick Start

```bash
# 1. Enable Corepack (uses the pinned Yarn version from packageManager)
# 2. Optional but recommended: explicitly activate Yarn 4.13.0
# 3. Install dependencies
corepack enable && corepack prepare yarn@4.13.0 --activate && yarn install

# Configure local credentials (gitignored)
cp local.settings.example.json local.settings.json
# Edit local.settings.json with your real Zoho Desk and Anthropic credentials

# Run locally via Azure Functions Core Tools emulator
yarn func:start

# Or run directly with hot reload (skips Functions emulator)
yarn dev
```

**Server runs on:** `http://localhost:9000` (or `http://localhost:7071` via `yarn func:start`)

## API Endpoints

### Core Ticket Operations

- `GET /api/tickets` - Search tickets
- `GET /api/tickets/:id` - Get ticket details
- `GET /api/tickets/:id/threads` - Get ticket conversation

### AI/RAG Features

- `POST /api/ai/tickets/:id/generate-response` - Generate AI response draft
- `POST /api/ai/tickets/:id/summarize` - Summarize ticket with insights
- `GET /api/ai/tickets/:id/similar-resolved` - Find similar resolved tickets

### Contact & Knowledge

- `GET /api/contacts/:id` - Get contact details
- `GET /api/kb/articles` - Search knowledge base
- `GET /api/kb/articles/:id` - Get KB article
- `GET /api/docs` - Search internal documentation

### System

- `GET /health` - Health check
- `GET /api` - API documentation

## Authentication

Use API key via query parameter or header:

```bash
# Query parameter
curl "http://localhost:9000/api/tickets?key=your-api-key"

# Header (recommended)
curl -H "X-API-Key: your-api-key" http://localhost:9000/api/tickets
```

## Features

### 🤖 AI-Powered Response Generation

```bash
curl -X POST http://localhost:9000/api/ai/tickets/123/generate-response \
  -H "X-API-Key: your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "tone": "professional",
    "includeReferences": true
  }'
```

Response includes:

- AI-generated draft response
- Suggested next steps
- Confidence score
- Reference to similar resolved tickets

### 📊 Ticket Summarization

```bash
curl -X POST http://localhost:9000/api/ai/tickets/123/summarize \
  -H "X-API-Key: your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "includeNextSteps": true,
    "maxLength": 500
  }'
```

Returns:

- Quick summary
- Sentiment analysis
- Predicted category
- Recommended actions

### 🔗 Similar Ticket Discovery

```bash
curl -X GET "http://localhost:9000/api/ai/tickets/123/similar-resolved?limit=5" \
  -H "X-API-Key: your-key"
```

Finds:

- Previously resolved similar cases
- Resolution approach reference
- Time-to-resolution estimate

## Configuration

### Configuration Model

This app uses a **two-tier config loading** approach that mirrors Azure Functions Linux hosting:

| Source | When used | How |
| --- | --- | --- |
| `local.settings.json` | Local dev only | Gitignored; copy from `local.settings.example.json` |
| Azure App Settings + Key Vault | Azure hosted | Injected as `process.env` at runtime |

Config is validated at startup via **Zod**. Missing or placeholder values fail fast with an explicit list:

```text
Invalid configuration (missing: ZOHO_DESK_ORG_ID, ANTHROPIC_API_KEY)
```

### Environment Variables

```env
# Server
FUNCTIONS_CUSTOMHANDLER_PORT=7071  # Set by Azure Functions runtime
PORT=9000                          # Fallback for direct Express startup
LOG_LEVEL=info
NODE_ENV=development

# API Authentication
BOXIE_API_KEY=your-secret-api-key
AUTH_MODE=header                   # or "query"
AUTH_HEADER_NAME=X-API-Key
AUTH_QUERY_PARAM=key

# Zoho Desk (strict ZOHO_DESK_* prefix required)
ZOHO_DESK_BASE_URL=https://desk.zoho.com/api/v1
ZOHO_DESK_ORG_ID=your-org-id
ZOHO_DESK_ACCOUNTS_URL=https://accounts.zoho.com

# Zoho Auth — use either static token OR full OAuth refresh set:
ZOHO_DESK_ACCESS_TOKEN=your-static-token
# --- OR ---
ZOHO_DESK_CLIENT_ID=your-client-id
ZOHO_DESK_CLIENT_SECRET=your-client-secret
ZOHO_DESK_REFRESH_TOKEN=your-refresh-token

# Zoho Knowledge Base
ZOHO_DESK_KB_ENABLED=true
ZOHO_DESK_KB_BASE_URL=https://desk.zoho.com/api/v1

# AI
AI_PROVIDER=anthropic              # or "azure_openai"
ANTHROPIC_API_KEY=your-anthropic-key
AI_MODEL=claude-sonnet-4-20250514
AI_ENABLED=true

# Azure OpenAI (required only when AI_PROVIDER=azure_openai)
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_ENDPOINT=
AZURE_OPENAI_DEPLOYMENT=

# Features
INTERNAL_DOCS_ENABLED=true
MOCK_MODE=false

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=60
```

**Local dev:** fill `local.settings.json` (gitignored) — never commit real credentials.

**Azure hosted:** set non-secret values as App Settings; set secrets as Key Vault references.
Key Vault secret names use TitleCase: `ZohoOrgId`, `ZohoClientSecret`, `ZohoRefreshToken`, `AnthropicApiKey`, `BoxieApiKey`.

## Project Structure

```text
src/
├── index.ts                 # Entry point
├── app.ts                   # Express app setup
├── config.ts                # Configuration
├── routes/
│   ├── tickets.ts          # Ticket endpoints
│   ├── contacts.ts         # Contact endpoints
│   ├── kb.ts               # Knowledge base endpoints
│   ├── docs.ts             # Documentation endpoints
│   └── ai.ts               # AI/RAG endpoints ✨ NEW
├── middleware/
│   ├── auth.ts
│   ├── errorHandler.ts
│   ├── rateLimit.ts
│   └── requestId.ts
├── services/
│   ├── zohoDeskClient.ts
│   ├── zohoKBClient.ts
│   └── internalDocs.ts
├── catalyst/               # AI/RAG Services
│   ├── functions/
│   ├── services/
│   └── utils/
└── utils/
    ├── http.ts
    ├── normalize.ts
    └── sanitize.ts
```

## Scripts

```bash
yarn build              # Compile TypeScript (src/ → dist/)
yarn start              # Run production server (node dist/index.js)
yarn dev                # Run with hot reload via tsx
yarn test               # Run tests
yarn lint               # Lint code
yarn type-check         # TypeScript type checking
yarn azure:deploy       # Deploy to Azure Function App (manual)
yarn azure:logs         # Tail Azure logs
yarn azure:config       # List App Service settings
```

### Local dev options

```bash
# Option 1: Azure Functions emulator (reads local.settings.json) — recommended
yarn func:start

# Option 2: Express directly (also reads local.settings.json)
yarn dev
```

## CI/CD Pipeline

### Automated Testing & Deployment

Every push and PR automatically runs:

- ✅ **Linting** — ESLint + Prettier
- ✅ **Type Checking** — TypeScript strict mode
- ✅ **Testing** — Vitest test suite
- ✅ **Build** — `tsc` compiles `src/` → `dist/`
- ✅ **Package** — zips `dist/`, `public/`, `host.json`, `package.json`, `node_modules` → `boxie-functionapp.zip`
- ✅ **Artifact upload** — uploaded to GitHub as `boxie` artifact (14-day retention)

**Deployment Pipeline (Azure DevOps):**

1. GitHub Actions CI builds and uploads `boxie-functionapp.zip`
2. Azure DevOps CD downloads the artifact from GitHub
3. Deploys to Azure Linux Function App using `run-from-package`
4. Runs smoke test against `/api/health`

> `dist/` is **never committed** — it is built fresh by CI on every merge to `main`.

**View Workflow Status:**

- [CI/CD Pipeline](https://github.com/wineshipping/boxie-ai-csr-express/actions/workflows/ci.yml)
- [Azure Deployment](https://github.com/wineshipping/boxie-ai-csr-express/actions/workflows/deploy-azure.yml)

## AI/RAG Architecture

### Integration Stack

- **Azure Functions (Linux)**: Custom handler hosting the Express app
- **Azure Key Vault**: Secret management (TitleCase secret names)
- **Anthropic Claude / Azure OpenAI**: Configurable AI provider
- **Zoho Desk API**: Ticket & contact data
- **Zoho KB API**: Knowledge base articles

### Response Generation Pipeline

1. Retrieve ticket & conversation history
2. Search similar resolved tickets & KB articles
3. Generate contextual response draft via Claude
4. Return with confidence score & references

### Supported AI Operations

- **Category Prediction**: Classify ticket type with confidence
- **Sentiment Analysis**: Detect customer emotion (positive/negative/neutral)
- **Priority Suggestion**: Recommend priority level
- **Response Generation**: Draft professional responses
- **Similarity Matching**: Find related resolved cases
- **Summarization**: Extract key information & next steps

## Differences from MCP Version

### This Version (Express REST)

- ✅ Standard HTTP REST endpoints
- ✅ No external SDK dependencies
- ✅ Simpler request/response models
- ✅ RESTful query parameters
- ✅ Dedicated AI/RAG endpoints
- ✅ Azure Functions Linux deployment

### Original MCP Version

- Single `/mcp/message` endpoint
- MCP protocol for tool routing
- Custom GPT Actions support
- Unified tool invocation

## Custom GPT Integration

Configure REST Actions in your Custom GPT:

```yaml
Actions:
  - name: Search Tickets
    method: GET
    url: https://your-api.com/api/tickets
    
  - name: Generate Response
    method: POST
    url: https://your-api.com/api/ai/tickets/{ticketId}/generate-response
    
  - name: Summarize Ticket
    method: POST
    url: https://your-api.com/api/ai/tickets/{ticketId}/summarize
    
  - name: Find Similar Cases
    method: GET
    url: https://your-api.com/api/ai/tickets/{ticketId}/similar-resolved
```

## Deployment

The primary deployment target is **Azure Functions Linux** (custom handler). See [DEPLOYMENT.md](./docs/DEPLOYMENT.md) for:

- Azure Functions + Bicep infrastructure provisioning
- Key Vault secret setup (TitleCase names)
- Azure App Settings configuration (`ZOHO_DESK_*` env vars)
- GitHub Actions CI + Azure DevOps CD pipeline
- Monitoring & troubleshooting

## Infrastructure as Code

Infrastructure deployment assets live in `devops/`.

### IaC Files

- `devops/main.bicep` - Core infrastructure for one environment (Function App, plan, App Insights, Log Analytics, Key Vault role assignment)
- `devops/params/test.bicepparam` - Test parameter values
- `devops/params/prod.bicepparam` - Production parameter values
- `devops/IAC.yml` - Azure DevOps pipeline that deploys `devops/main.bicep` to test, then production
- `devops/azure-pipelines-cd.yml` - Azure DevOps pipeline that deploys the application package after infrastructure is in place

### IaC Notes

- Storage accounts are referenced as existing resources.
- Key Vaults are referenced as existing resources: `opttest-kv` and `optprod-kv`.
- Each Function App uses a system-assigned identity and receives the `Key Vault Secrets User` role on its environment Key Vault.
- Application settings include Key Vault references for secrets.

### Secret Naming

- Secret names are expected in TitleCase to match the existing OPT Key Vault convention.
- Current secret names: `BoxieApiKey`, `ZohoOrgId`, `ZohoClientId`, `ZohoClientSecret`, `ZohoRefreshToken`, `AnthropicApiKey`, `AzureOpenaiApiKey`.
- Function App runtime variables use strict Zoho Desk names: `ZOHO_DESK_ORG_ID`, `ZOHO_DESK_CLIENT_ID`, `ZOHO_DESK_CLIENT_SECRET`, `ZOHO_DESK_REFRESH_TOKEN`, `ZOHO_DESK_BASE_URL`, `ZOHO_DESK_KB_BASE_URL`, `ZOHO_DESK_KB_ENABLED`, `ZOHO_DESK_ACCOUNTS_URL`.

### Values To Confirm

1. Existing storage account names in the parameter files:
   `devops/params/test.bicepparam`: `stboxietest01`
   `devops/params/prod.bicepparam`: `stboxieprod01`
2. Secret names in both parameter files under `secretNames`.
3. `githubRepository` in `devops/azure-pipelines-cd.yml`.
4. Azure DevOps secret variable `github-pat` with permission to read GitHub Actions artifacts.
5. Azure DevOps environment approvals on `boxie-production`.

### Manual IaC Deployment

From an authenticated shell:

```bash
az deployment group create \
  --resource-group rg-boxie-test \
  --template-file devops/main.bicep \
  --parameters devops/params/test.bicepparam

az deployment group create \
  --resource-group rg-boxie-prod \
  --template-file devops/main.bicep \
  --parameters devops/params/prod.bicepparam
```

## Testing

```bash
# Run all tests
yarn test

# Watch mode
yarn test:watch

# Coverage
yarn test:coverage
```

## Performance

Expected response times:

- Basic ticket operations: **<500ms**
- AI response generation: **1-3s**
- Similarity search: **2-5s**
- Knowledge base search: **<1s**

## Production Checklist

- [x] Azure Functions Linux custom handler (`host.json` with `enableForwardingHttpRequest`)
- [x] `FUNCTIONS_CUSTOMHANDLER_PORT` supported in port resolution
- [x] Key Vault references configured for all secrets (TitleCase names)
- [x] `ZOHO_DESK_*` env var naming enforced — no legacy aliases or fallbacks
- [x] Zod config validation at startup — fails fast with a list of missing vars
- [x] Startup log reports config sources without exposing secret values
- [x] `dist/` gitignored — built fresh by CI on every merge
- [x] `local.settings.json` gitignored — never commit local credentials
- [x] GitHub Actions CI builds and packages `boxie-functionapp.zip`
- [x] Azure DevOps CD deploys using `run-from-package`
- [x] `NODE_ENV=production`, HTTPS enforced by Azure
- [x] Pino JSON logging, Application Insights integration
- [x] `GET /health` smoke-tested by CD pipeline
- [x] Rate limiting: 60 req/min (configurable)

**Remaining for first deployment:**

- [ ] Add Key Vault secrets: `ZohoOrgId`, `ZohoClientId`, `ZohoClientSecret`, `ZohoRefreshToken`, `AnthropicApiKey`, `BoxieApiKey`
- [ ] Configure Azure App Settings: `ZOHO_DESK_BASE_URL`, `ZOHO_DESK_ACCOUNTS_URL`, `AI_PROVIDER`, `AI_MODEL`, etc.
- [ ] Set `GITHUB_PAT` in Azure DevOps pipeline variables (for artifact download)
- [ ] Validate Zoho OAuth credentials and confirm token refresh works

## Support

- **Issues**: File issue in repository
- **Original MCP version**: See MIGRATION_MCP_TO_EXPRESS.md
- **Architecture**: See docs/architecture.md
- **Deployment**: See [DEPLOYMENT.md](./docs/DEPLOYMENT.md)
- **CI/CD Setup**: See [GITHUB_ACTIONS_SETUP.md](./docs/GITHUB_ACTIONS_SETUP.md)

## License

MIT

---

**Last Updated:** March 2026

**Status:** ✅ **Production Ready — Azure Functions Linux, CI/CD automated**

**Build Status:** ![CI/CD](https://img.shields.io/github/actions/workflow/status/wineshipping/boxie-ai-csr-express/ci.yml?branch=main&label=CI%2FCD)
