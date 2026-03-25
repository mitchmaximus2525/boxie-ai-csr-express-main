# Deployment Guide

This guide covers deploying Boxie AI CSR to **Azure App Service** (primary) and optionally to **Zoho Catalyst** (legacy).

## Table of Contents

1. [Pre-Deployment Checklist](#pre-deployment-checklist)
2. [Environment Configuration](#environment-configuration)
3. [Local Development](#local-development)
4. [Azure App Service Deployment](#azure-app-service-deployment)
5. [Zoho Desk Extension Setup](#zoho-desk-extension-setup)
6. [Health Checks](#health-checks)
7. [Monitoring](#monitoring)
8. [Troubleshooting](#troubleshooting)
9. [Rollback Procedures](#rollback-procedures)
10. [Legacy: Zoho Catalyst Deployment](#legacy-zoho-catalyst-deployment)

## Pre-Deployment Checklist

Before deploying, ensure:

- ✅ All tests passing: `yarn test`
- ✅ No TypeScript errors: `yarn type-check`
- ✅ No linting issues: `yarn lint`
- ✅ Code builds successfully: `yarn build`
- ✅ Azure CLI installed: `az --version`
- ✅ Logged into Azure: `az login`
- ✅ `local.settings.json` configured with credentials for local runs
- ✅ Zoho Desk API credentials valid
- ✅ Zoho KB API credentials valid
- ✅ Health check endpoint responds correctly

## Environment Configuration

### Required Variables

Configure these in **Azure App Service Application Settings** (or `local.settings.json` for local dev):

```env
# Application
NODE_ENV=production
LOG_LEVEL=info

# API Authentication
AUTH_MODE=header
AUTH_HEADER_NAME=X-API-Key
BOXIE_API_KEY=<your-api-key>

# Zoho Desk Integration
ZOHO_DESK_BASE_URL=https://desk.zoho.com/api/v1
ZOHO_DESK_ORG_ID=<your-org-id>

# Zoho OAuth (provide EITHER a static token OR refresh credentials)
ZOHO_DESK_ACCESS_TOKEN=<your-desk-api-token>
# -- OR --
ZOHO_DESK_CLIENT_ID=<your-client-id>
ZOHO_DESK_CLIENT_SECRET=<your-client-secret>
ZOHO_DESK_REFRESH_TOKEN=<your-refresh-token>
ZOHO_DESK_ACCOUNTS_URL=https://accounts.zoho.com

# Zoho Knowledge Base
ZOHO_DESK_KB_BASE_URL=https://desk.zoho.com/api/v1
ZOHO_DESK_KB_ENABLED=true

# AI (Anthropic Claude)
ANTHROPIC_API_KEY=<your-anthropic-key>
AI_MODEL=claude-sonnet-4-20250514
AI_ENABLED=true

# Internal Docs
INTERNAL_DOCS_ENABLED=true

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=60

# Mock Mode (development only)
MOCK_MODE=false
```

### Setting Variables in Azure

**Via Azure Portal:**

1. Go to your App Service → **Configuration** → **Application settings**
2. Click **+ New application setting** for each variable
3. Click **Save** and **Continue** to restart

**Via Azure CLI:**

```bash
az webapp config appsettings set \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --settings \
    BOXIE_API_KEY="<your-api-key>" \
    ZOHO_DESK_ORG_ID="<your-org-id>" \
    ZOHO_DESK_CLIENT_ID="<your-client-id>" \
    ZOHO_DESK_CLIENT_SECRET="<your-client-secret>" \
    ZOHO_DESK_REFRESH_TOKEN="<your-refresh-token>" \
    ANTHROPIC_API_KEY="<your-anthropic-key>" \
    NODE_ENV="production" \
    LOG_LEVEL="info"
```

### Secrets Management

For production, store sensitive values in **Azure Key Vault** and reference them from App Service:

```bash
# 1. Create a Key Vault
az keyvault create --name boxie-kv --resource-group boxie-rg --location westus2

# 2. Add secrets
az keyvault secret set --vault-name boxie-kv --name ANTHROPIC-API-KEY --value "<your-key>"
az keyvault secret set --vault-name boxie-kv --name ZOHO-DESK-CLIENT-SECRET --value "<your-secret>"
az keyvault secret set --vault-name boxie-kv --name ZOHO-DESK-REFRESH-TOKEN --value "<your-token>"
az keyvault secret set --vault-name boxie-kv --name BOXIE-API-KEY --value "<your-key>"

# 3. Grant App Service access to Key Vault
az webapp identity assign --name boxie-ai-csr-express --resource-group boxie-rg
# Copy the principalId from the output, then:
az keyvault set-policy --name boxie-kv --object-id <principalId> --secret-permissions get

# 4. Reference in App Settings (format: @Microsoft.KeyVault(SecretUri=...))
az webapp config appsettings set \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --settings \
    ANTHROPIC_API_KEY="@Microsoft.KeyVault(VaultName=boxie-kv;SecretName=ANTHROPIC-API-KEY)"
```

**Never:**

- Commit `local.settings.json` files with secrets
- Store secrets in `local.settings.json` (use placeholders only)
- Log sensitive values
- Hardcode credentials in code

## Local Development

### Development Server

```bash
# 1. Install dependencies
yarn install

# 2. Copy local JSON config template
cp local.settings.example.json local.settings.json

# 3. Configure local.settings.json with your credentials

# 4. Start development server with hot reload
yarn dev

# 5. Test the server
curl -H "X-API-Key: your-key" http://localhost:9000/health
```

The development server runs on `http://localhost:9000` with:

- ✅ TypeScript watch mode
- ✅ Auto-reload on file changes
- ✅ Pretty-printed logs

### Testing Before Deployment

```bash
# Run linting
yarn lint

# Fix linting issues
yarn lint:fix

# Type check
yarn type-check

# Run tests
yarn test

# Generate coverage
yarn test:coverage

# Start production build locally
yarn start
```

## Azure App Service Deployment

### Prerequisites

1. **Azure Account** — [portal.azure.com](https://portal.azure.com)
2. **Azure CLI** — [Install Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli)
3. **Login:** `az login`

### Provision the App Service

```bash
# 1. Create a resource group
az group create --name boxie-rg --location westus2

# 2. Create an App Service Plan (B1 is the cheapest production tier)
az appservice plan create \
  --name boxie-plan \
  --resource-group boxie-rg \
  --sku B1 \
  --is-linux

# 3. Create the App Service
az webapp create \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --plan boxie-plan \
  --runtime "NODE:18-lts"

# 4. Set the startup command
az webapp config set \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --startup-file "node dist/index.js"

# 5. Set environment variables (see Environment Configuration above)

# 6. Download the publish profile for GitHub Actions
az webapp deployment list-publishing-profiles \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --xml
```

> **Note:** If `boxie-ai-csr-express` is taken, pick another name — it becomes `<name>.azurewebsites.net`. Change `westus2` to whichever region is closest to your users.

### Deploy via GitHub Actions (Recommended)

A GitHub Actions workflow is configured at `.github/workflows/deploy-azure.yml`. It runs tests and deploys automatically on pushes to `main`.

**Setup:**

1. Copy the XML output from the publish profile command above
2. In your GitHub repo, go to **Settings → Secrets and variables → Actions**
3. Create a secret named `AZURE_WEBAPP_PUBLISH_PROFILE` with the XML content
4. Update `AZURE_WEBAPP_NAME` in the workflow file if your app name differs

Pushes to `main` will now automatically test and deploy.

### Deploy via Azure CLI (Manual)

```bash
# 1. Build
yarn build

# 2. Create deployment zip
zip -r deploy.zip dist/ public/ package.json yarn.lock node_modules/ -x "node_modules/.cache/*"

# 3. Deploy
yarn azure:deploy
# Or directly:
az webapp deploy --resource-group boxie-rg --name boxie-ai-csr-express --src-path deploy.zip --type zip
```

### What Azure App Service Provides

| Feature | Benefit |
|---------|---------|
| **Managed hosting** | No OS/server patching |
| **Auto-scaling** | Scale up/out based on load (Standard tier+) |
| **HTTPS/TLS** | Free managed TLS certificates |
| **Custom domains** | Map your own domain |
| **Deployment slots** | Zero-downtime deployments (Standard tier+) |
| **Application Settings** | Secure encrypted env vars |
| **Logging & Diagnostics** | Built-in log streaming, App Insights integration |
| **Key Vault integration** | Secure secret references |

### Post-Deployment Verification

```bash
# Test the health endpoint
curl -H "X-API-Key: your-key" https://boxie-ai-csr-express.azurewebsites.net/health

# View live logs
yarn azure:logs
# Or:
az webapp log tail --resource-group boxie-rg --name boxie-ai-csr-express

# Check app settings
yarn azure:config
```

Expected health response (200 OK):

```json
{
  "status": "ok",
  "timestamp": "2026-03-16T10:30:00Z",
  "version": "1.0.0",
  "circuitBreakers": {
    "zoho-desk": { "state": "CLOSED" },
    "zoho-kb": { "state": "CLOSED" }
  }
}
```

## Zoho Desk Extension Setup

Once deployed, register as a Zoho Desk Extension.

### Create Extension in Zoho Desk

1. **Open Zoho Desk Admin**
   - Go to [desk.zoho.com](https://desk.zoho.com)
   - Click Settings → Extensions

2. **Create New Extension**
   - Click "+ New Extension"
   - Fill in details:
     - **Extension Name:** Boxie AI CSR
     - **Description:** CSR Copilot with AI-Powered Support
     - **Extension URL:** `https://boxie-ai-csr-express.azurewebsites.net`
     - **Scope:** Support, Customization
     - **Authentication:** API Key

3. **Configure Permissions**
   - ✅ Read tickets
   - ✅ Read contacts
   - ✅ Read knowledge base
   - ✅ Create/update ticket threads

4. **Set API Key**
   - Use the `BOXIE_API_KEY` value from your App Service settings

### Register Widget (Optional)

If using the Desk Widget interface:

1. **Create Widget in Zoho Desk**
   - Settings → Canvas → New Widget
   - Point to your extension's widget URL

2. **Configure Widget Display**
   - Show in: Ticket view
   - Position: Right sidebar
   - Permissions needed

3. **Test in Desk**
   - Open a ticket
   - Widget should appear
   - Verify API communication works

### Enable for Team

1. **Publish Extension** — make available to all agents
2. **Train Users** — show AI features, response generation workflow
3. **Monitor Usage** — track adoption, collect feedback, monitor error rates

## Health Checks

### Azure Health Probe

Configure an Azure health check to automatically restart unhealthy instances:

**Via Azure Portal:**

1. App Service → **Health check** (under Monitoring)
2. Set path to `/health`
3. Enable health check

**Via CLI:**

```bash
az webapp config set \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --generic-configurations '{"healthCheckPath": "/health"}'
```

### Manual Health Check

```bash
curl -H "X-API-Key: your-key" https://boxie-ai-csr-express.azurewebsites.net/health
```

## Monitoring

### Azure Log Streaming

```bash
# Stream live logs
az webapp log tail --resource-group boxie-rg --name boxie-ai-csr-express

# Or use the Yarn script
yarn azure:logs
```

### Azure Application Insights (Recommended)

For advanced monitoring, enable Application Insights:

```bash
# Create Application Insights resource
az monitor app-insights component create \
  --app boxie-insights \
  --location westus2 \
  --resource-group boxie-rg

# Link to App Service (auto-instrumentation)
az monitor app-insights component connect-webapp \
  --app boxie-insights \
  --resource-group boxie-rg \
  --web-app boxie-ai-csr-express
```

This gives you:

- Request/response metrics (latency, error rate, throughput)
- Dependency tracking (Zoho API calls, Anthropic calls)
- Live metrics stream
- Failure analysis
- Application map

### Metrics to Monitor

- **Request latency:** P50, P95, P99 (target: <1s)
- **Error rate:** 4xx and 5xx per minute (target: <0.5%)
- **Circuit breaker state:** Alert if any OPEN
- **Cache hit ratio:** Should be >60% (healthy)
- **Zoho API response time:** Watch for degradation

### Azure Monitor Alerts

Set up alerts in Azure Portal → **Monitor → Alerts → New alert rule**:

| Metric | Condition | Threshold |
|---|---|---|
| HTTP 5xx | Greater than | 5 per 5 minutes |
| Response time | Greater than | 5 seconds (P95) |
| CPU percentage | Greater than | 80% |
| Memory percentage | Greater than | 80% |

### Sentry Integration (Optional)

For error tracking:

```bash
yarn add @sentry/node @sentry/tracing
```

Set `SENTRY_DSN` in App Service Application Settings.

## Troubleshooting

### Common Issues & Solutions

#### Deployment Fails

**Problem:** GitHub Actions deploy fails

**Solutions:**

- Verify `AZURE_WEBAPP_PUBLISH_PROFILE` secret is set correctly in GitHub
- Check that the App Service name in the workflow matches your actual app
- Review the Actions log for specific errors

#### App Returns 500 Errors

**Problem:** Zoho API calls failing

**Check Circuit Breaker:**

```bash
curl -H "X-API-Key: your-key" https://boxie-ai-csr-express.azurewebsites.net/health
# If circuit breaker state is "OPEN", wait 60s for auto-recovery
```

**Check Logs:**

```bash
az webapp log tail --resource-group boxie-rg --name boxie-ai-csr-express
```

**Common Causes:**

- Zoho API is down (circuit breaker opens automatically)
- Invalid OAuth credentials in App Settings
- Zoho Desk/KB API endpoint unreachable
- Rate limit exceeded (auto-recovers after 60s)

**Fix:**

```bash
# Update environment variables
az webapp config appsettings set \
  --name boxie-ai-csr-express \
  --resource-group boxie-rg \
  --settings ZOHO_DESK_CLIENT_ID="new-id" ZOHO_DESK_CLIENT_SECRET="new-secret"
# App restarts automatically after settings change
```

#### High Response Times

**Likely Causes:**

- Cold start after idle period
- Zoho API slow (>2s responses)
- Cache miss (uncached queries hit external APIs)

**Solutions:**

- Enable **Always On** in App Service Configuration (Standard tier+)
- Monitor cache hit ratio
- Check Zoho API status

#### Authentication Failures

**Problem:** 401 Unauthorized on every request

```bash
# Verify API key is being sent correctly
curl -H "X-API-Key: your-key" https://boxie-ai-csr-express.azurewebsites.net/health

# Or with query parameter
curl "https://boxie-ai-csr-express.azurewebsites.net/health?key=your-key"
```

**Solutions:**

- Verify `BOXIE_API_KEY` in App Service matches what you're sending
- Check `AUTH_MODE` setting (default: `query`)

#### Rate Limit Exceeded

**Info:** Built-in limit is 60 requests/minute per IP. Resets automatically.

**Solutions:**

- Spread requests over time
- Results are cached automatically
- Adjust `RATE_LIMIT_MAX_REQUESTS` if needed

#### Memory / CPU Issues

Scale up the App Service Plan:

```bash
# Scale to a larger tier
az appservice plan update --name boxie-plan --resource-group boxie-rg --sku S1

# Typical memory usage:
# Node.js baseline: ~50MB
# Express + deps: ~100MB
# Cached data: ~50-100MB
```

## Rollback Procedures

### Azure Rollback

**Option 1: Redeploy previous commit**

```bash
git revert HEAD
git push origin main
# GitHub Actions will auto-deploy the reverted code
```

**Option 2: Use deployment slots (Standard tier+)**

```bash
# Create a staging slot
az webapp deployment slot create --name boxie-ai-csr-express --resource-group boxie-rg --slot staging

# Deploy to staging first, then swap
az webapp deployment slot swap --name boxie-ai-csr-express --resource-group boxie-rg --slot staging
```

### Verifying After Rollback

```bash
curl -H "X-API-Key: your-key" https://boxie-ai-csr-express.azurewebsites.net/health
az webapp log tail --resource-group boxie-rg --name boxie-ai-csr-express
```

## Disaster Recovery

Since Boxie is stateless (no persistent storage), recovery focuses on service restoration:

1. **Identify** affected time period from logs
2. **Check** if Zoho Desk/KB have the data (they do — authoritative source)
3. **Redeploy** from last working commit
4. **Verify** all endpoints responding
5. **Monitor** error rates return to baseline

## Scaling

### Vertical Scaling (Scale Up)

```bash
# Scale the plan tier
az appservice plan update --name boxie-plan --resource-group boxie-rg --sku S1
```

| Tier | CPU | Memory | Cost | Use Case |
|---|---|---|---|---|
| B1 | 1 core | 1.75 GB | ~$13/mo | Low traffic, getting started |
| S1 | 1 core | 1.75 GB | ~$70/mo | Production (Always On, slots, auto-scale) |
| P1v3 | 2 cores | 8 GB | ~$140/mo | High traffic |

### Horizontal Scaling (Scale Out)

Standard tier and above support auto-scaling:

```bash
az monitor autoscale create \
  --resource-group boxie-rg \
  --resource boxie-plan \
  --resource-type Microsoft.Web/serverfarms \
  --min-count 1 \
  --max-count 5 \
  --count 1
```

> **Note:** When scaling to multiple instances, the in-memory cache (`node-cache`) and rate limiter (`express-rate-limit`) are per-instance. For shared state across instances, consider Azure Cache for Redis.

## Compliance & Security

### Security Best Practices

- ✅ **Rotate API keys** every 90 days — update in App Service settings
- ✅ **Use HTTPS** — enforced by Azure App Service
- ✅ **Store secrets in Key Vault** — never in code or config files
- ✅ **Rate limiting** enabled (60 req/min per IP)
- ✅ **Input validation** via Zod on all endpoints
- ✅ **Security headers** via Helmet.js
- ✅ **CORS** restricted to Zoho domains

### Dependency Management

```bash
# Check for vulnerabilities
yarn npm audit

# Update dependencies
yarn up

# Verify after update
yarn type-check
yarn test
```

## Legacy: Zoho Catalyst Deployment

The app can still be deployed to Zoho Catalyst. The Catalyst config files (`catalyst.json`, `catalyst.config.json`) remain in the repo.

### Prerequisites

```bash
yarn dlx zcatalyst-cli --version
zcat auth
```

### Deploy

```bash
yarn build
zcat deploy
```

### Logs

```bash
zcat logs smartSupportSearch --follow
```

The port binding automatically detects the Catalyst environment via `X_ZOHO_CATALYST_LISTEN_PORT`.

---

**Last Updated:** March 16, 2026
**Version:** 3.0.0 (Azure App Service + Catalyst legacy)
**Primary Platform:** Azure App Service
**Legacy Platform:** Zoho Catalyst
