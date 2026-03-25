# Azure Deployment Guide

This guide reflects the current deployment model for Boxie AI CSR Express:

- GitHub Actions CI builds and publishes `boxie-functionapp.zip`
- Azure DevOps CD downloads the CI artifact for the exact commit SHA
- Azure infrastructure is provisioned from `infra/`
- Azure DevOps deploys separately to staging and production resources

## Architecture Overview

```text
GitHub Actions CI
  -> lint / test / code-quality
  -> build package artifact: boxie-functionapp.zip

Azure DevOps CD
  -> trigger on main
  -> fetch the CI artifact for the exact commit SHA
  -> deploy infra from Bicep
  -> deploy package to staging app
  -> smoke test staging app
  -> deploy package to production app
  -> smoke test production app
```

## Prerequisites

Before deploying, ensure you have:

- ✅ Azure subscription with appropriate permissions
- ✅ Azure Key Vault instance created (or Bicep deployment will create it)
- ✅ Bicep templates in `infra/` deployed via `az deployment` or Azure DevOps
- ✅ Zoho Desk OAuth app credentials (Client ID, Client Secret, Refresh Token)
- ✅ Anthropic API key
- ✅ Boxie API key

## Step 1: Deploy Infrastructure (Bicep)

The Bicep templates create or configure:
- Function App and App Service Plan
- Application Insights
- Log Analytics workspace
- Key Vault RBAC assignment for the app managed identity

### Deploy using Azure CLI

```bash
# Set variables
RESOURCE_GROUP="rg-boxie-ai-csr"
LOCATION="East US"
ENVIRONMENT="production"  # or "staging"

# Create resource group
az group create \
  --name "$RESOURCE_GROUP" \
  --location "$LOCATION"

# Deploy Bicep template
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --template-file infra/main.bicep \
  --parameters appName="boxie-ai-csr-${ENVIRONMENT}"
```

**Output includes:**
- App Service name: `boxie-ai-csr-{environment}`
- Key Vault name: `kv-boxie-{environment}-{randomSuffix}`
- Application Insights connection string

## Step 2: Create Key Vault Secrets

Create the following secrets in Azure Key Vault with **TitleCase** names:

```bash
KEYVAULT_NAME="kv-boxie-prod-abc123"  # Replace with your Key Vault name

# Zoho Credentials (all required)
az keyvault secret set \
  --vault-name "$KEYVAULT_NAME" \
  --name "ZohoOrgId" \
  --value "YOUR_ZOHO_ORG_ID"

az keyvault secret set \
  --vault-name "$KEYVAULT_NAME" \
  --name "ZohoClientId" \
  --value "YOUR_ZOHO_CLIENT_ID"

az keyvault secret set \
  --vault-name "$KEYVAULT_NAME" \
  --name "ZohoClientSecret" \
  --value "YOUR_ZOHO_CLIENT_SECRET"

az keyvault secret set \
  --vault-name "$KEYVAULT_NAME" \
  --name "ZohoRefreshToken" \
  --value "YOUR_ZOHO_REFRESH_TOKEN"

# Anthropic API Key
az keyvault secret set \
  --vault-name "$KEYVAULT_NAME" \
  --name "AnthropicApiKey" \
  --value "YOUR_ANTHROPIC_API_KEY"

# Boxie API Key
az keyvault secret set \
  --vault-name "$KEYVAULT_NAME" \
  --name "BoxieApiKey" \
  --value "YOUR_BOXIE_API_KEY"
```

**Output for each:**
```
{
  "id": "https://kv-boxie-prod-abc123.vault.azure.net/secrets/ZohoOrgId/1a2b3c4d5e6f7g8h9i0j",
  "name": "ZohoOrgId",
  ...
}
```

Note the secret name (e.g., `ZohoOrgId`) for use in Application Settings.

## Step 3: Configure App Service Application Settings

Set Application Settings in Azure App Service. These can be configured via:
- Azure Portal UI
- Azure CLI
- Bicep (parameters)

### Using Azure CLI

```bash
APP_SERVICE_NAME="boxie-ai-csr-production"
RESOURCE_GROUP="rg-boxie-ai-csr"
KEYVAULT_NAME="kv-boxie-prod-abc123"

# Get Key Vault resource ID
KEYVAULT_ID=$(az keyvault show \
  --name "$KEYVAULT_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query id \
  --output tsv)

# Set Application Settings with Key Vault references
az webapp config appsettings set \
  --resource-group "$RESOURCE_GROUP" \
  --name "$APP_SERVICE_NAME" \
  --settings \
    "ZOHO_DESK_BASE_URL=https://desk.zoho.com" \
    "ZOHO_DESK_KB_BASE_URL=https://kb.zoho.com" \
    "ZOHO_DESK_ACCOUNTS_URL=https://accounts.zoho.com" \
    "ZOHO_DESK_KB_ENABLED=true" \
    "ANTHROPIC_MODEL=claude-3-5-sonnet-20241022" \
    "NODE_ENV=production" \
    "BOXIE_API_KEY=@Microsoft.KeyVault(SecretUri=${KEYVAULT_ID}/secrets/BoxieApiKey/)" \
    "ZOHO_DESK_ORG_ID=@Microsoft.KeyVault(SecretUri=${KEYVAULT_ID}/secrets/ZohoOrgId/)" \
    "ZOHO_DESK_CLIENT_ID=@Microsoft.KeyVault(SecretUri=${KEYVAULT_ID}/secrets/ZohoClientId/)" \
    "ZOHO_DESK_CLIENT_SECRET=@Microsoft.KeyVault(SecretUri=${KEYVAULT_ID}/secrets/ZohoClientSecret/)" \
    "ZOHO_DESK_REFRESH_TOKEN=@Microsoft.KeyVault(SecretUri=${KEYVAULT_ID}/secrets/ZohoRefreshToken/)" \
    "ANTHROPIC_API_KEY=@Microsoft.KeyVault(SecretUri=${KEYVAULT_ID}/secrets/AnthropicApiKey/)"
```

### Using Azure Portal

1. Navigate to **App Service** → your app
2. Click **Configuration** → **Application settings**
3. Add the following settings:

| Name | Value | Type |
|------|-------|------|
| `ZOHO_DESK_BASE_URL` | `https://desk.zoho.com` | Regular |
| `ZOHO_DESK_KB_BASE_URL` | `https://kb.zoho.com` | Regular |
| `ZOHO_DESK_ACCOUNTS_URL` | `https://accounts.zoho.com` | Regular |
| `ZOHO_DESK_KB_ENABLED` | `true` | Regular |
| `ANTHROPIC_MODEL` | `claude-3-5-sonnet-20241022` | Regular |
| `NODE_ENV` | `production` | Regular |
| `BOXIE_API_KEY` | `@Microsoft.KeyVault(SecretUri=https://kv-boxie-prod-abc123.vault.azure.net/secrets/BoxieApiKey/)` | Key Vault Reference |
| `ZOHO_DESK_ORG_ID` | `@Microsoft.KeyVault(SecretUri=https://kv-boxie-prod-abc123.vault.azure.net/secrets/ZohoOrgId/)` | Key Vault Reference |
| `ZOHO_DESK_CLIENT_ID` | `@Microsoft.KeyVault(SecretUri=https://kv-boxie-prod-abc123.vault.azure.net/secrets/ZohoClientId/)` | Key Vault Reference |
| `ZOHO_DESK_CLIENT_SECRET` | `@Microsoft.KeyVault(SecretUri=https://kv-boxie-prod-abc123.vault.azure.net/secrets/ZohoClientSecret/)` | Key Vault Reference |
| `ZOHO_DESK_REFRESH_TOKEN` | `@Microsoft.KeyVault(SecretUri=https://kv-boxie-prod-abc123.vault.azure.net/secrets/ZohoRefreshToken/)` | Key Vault Reference |
| `ANTHROPIC_API_KEY` | `@Microsoft.KeyVault(SecretUri=https://kv-boxie-prod-abc123.vault.azure.net/secrets/AnthropicApiKey/)` | Key Vault Reference |

4. Click **Save** and confirm restart.

## Step 4: Verify Deployment Health

### Check Application Settings Loaded

```bash
# View current app settings (secrets marked as masked)
az webapp config appsettings list \
  --resource-group "$RESOURCE_GROUP" \
  --name "$APP_SERVICE_NAME" \
  --query '[].{Name:name, Value:value}'

# Output should show all ZOHO_DESK_* and system vars
```

### Test Health Endpoint

```bash
# Get app URL
APP_URL=$(az webapp show \
  --resource-group "$RESOURCE_GROUP" \
  --name "$APP_SERVICE_NAME" \
  --query defaultHostName \
  --output tsv)

# Test health endpoint
curl -X GET "https://${APP_URL}/health"

# Expected response:
# {"status":"ok","timestamp":"2026-03-17T15:30:45.123Z",...}
```

### Check Logs in Application Insights

```bash
# Stream live logs from App Service
az webapp log tail \
  --resource-group "$RESOURCE_GROUP" \
  --name "$APP_SERVICE_NAME" \
  --provider "Application Insights"
```

Look for:
- ✅ `✓ Configuration loaded successfully` — Config loading passed
- ✅ `✓ Zoho OAuth client initialized` — Zoho credentials valid
- ✅ `✓ Health check passed` — Server healthy

## Step 5: Deploy Application Code

### Via Azure DevOps CD Pipeline

1. Merge or push to `main`
2. GitHub Actions CI builds `boxie-functionapp.zip`
3. Azure DevOps CD triggers from `main`
4. Azure DevOps downloads the CI artifact for the exact commit SHA
5. Azure DevOps deploys to staging, smoke tests it, then deploys to production and smoke tests it

### Manual Deployment (Direct)

```bash
# Build locally
yarn install
yarn build

# Create deployment package
cd deploy
zip -r ../boxie-functionapp.zip .
cd ..

# Deploy
az webapp deployment source config-zip \
  --resource-group "$RESOURCE_GROUP" \
  --name "$APP_SERVICE_NAME" \
  --src-path boxie-functionapp.zip
```

Monitor deployment:
```bash
# Watch deployment status
az webapp deployment operation list \
  --resource-group "$RESOURCE_GROUP" \
  --name "$APP_SERVICE_NAME" \
  --query '[0].{Status:status, EndTime:end_time}'
```

## Environment-Specific Configuration

### Staging Environment

For staging (`-staging` suffix), use the appropriate Bicep parameters:

```bash
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --template-file infra/main.bicep \
  --parameters appName="boxie-ai-csr-staging"
```

Then create separate Key Vault and Application Settings:
- Key Vault name: `kv-boxie-staging-{randomSuffix}`
- App Service name: `boxie-ai-csr-staging`
- Secrets: Same structure, different values for staging Zoho/Anthropic credentials

### Production Environment

For production (`-prod` suffix), use the appropriate Bicep parameters:

```bash
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --template-file infra/main.bicep \
  --parameters appName="boxie-ai-csr-production"
```

**Differences:**
- Key Vault name: `kv-boxie-prod-{randomSuffix}`
- App Service name: `boxie-ai-csr-production`
- Secrets: Production Zoho/Anthropic credentials (DO NOT reuse staging credentials)
- URL: `https://boxie-ai-csr-production.azurewebsites.net`

## Troubleshooting

### Key Vault Access Denied

**Error:** `401 Unauthorized` when App Service tries to read secrets

**Fix:**
1. Verify App Service managed identity has Reader role on Key Vault:
   ```bash
   az role assignment create \
     --assignee-object-id $(az webapp identity show \
       --resource-group "$RESOURCE_GROUP" \
       --name "$APP_SERVICE_NAME" \
       --query principalId \
       --output tsv) \
     --role "Key Vault Secrets User" \
     --scope "$KEYVAULT_ID"
   ```
2. Check that `RBAC` is enabled on Key Vault (not Access Policies)

### Missing ZOHO_DESK_* Environment Variables

**Error:** `ValidationError: env.ZOHO_DESK_BASE_URL is required` in logs

**Fix:**
1. Verify all Application Settings are set:
   ```bash
   az webapp config appsettings list \
     --resource-group "$RESOURCE_GROUP" \
     --name "$APP_SERVICE_NAME" | grep ZOHO_DESK
   ```
2. Ensure no typos in setting names (case-sensitive)
3. Restart App Service:
   ```bash
   az webapp restart \
     --resource-group "$RESOURCE_GROUP" \
     --name "$APP_SERVICE_NAME"
   ```

### Configuration Not Loading

**Error:** `Error: local.settings.json not found`


In App Service:
- ✅ All configuration values come from Application Settings and Key Vault
- ❌ Do not attempt to upload or reference any local config files in production

In App Service:

- ✅ All configuration values come from Application Settings and Key Vault
- ❌ Do not attempt to upload or reference any local config files in production

### Invalid Zoho Credentials

**Error:** `403 Forbidden` from Zoho API

**Fix:**

1. Verify credentials in Key Vault:

```bash
   az keyvault secret show \
     --vault-name "$KEYVAULT_NAME" \
     --name "ZohoOrgId" \
     --query value \
     --output tsv
   ```
2. Re-authenticate Zoho OAuth if refresh token expired:
   - Go to Zoho Developer Console
   - Regenerate OAuth app credentials
   - Update `ZohoClientId` and `ZohoClientSecret` in Key Vault
   - Obtain new `ZohoRefreshToken` from Zoho OAuth flow
   - Update `ZohoRefreshToken` secret
   - Restart App Service

## Summary of Variables

| Variable | Type | Source | Example |
|----------|------|--------|---------|
| `ZOHO_DESK_BASE_URL` | Static | App Setting | `https://desk.zoho.com` |
| `ZOHO_DESK_KB_BASE_URL` | Static | App Setting | `https://kb.zoho.com` |
| `ZOHO_DESK_ACCOUNTS_URL` | Static | App Setting | `https://accounts.zoho.com` |
| `ZOHO_DESK_KB_ENABLED` | Static | App Setting | `true` |
| `ZOHO_DESK_ORG_ID` | Secret | Key Vault Reference | `<org-id>` |
| `ZOHO_DESK_CLIENT_ID` | Secret | Key Vault Reference | `<client-id>` |
| `ZOHO_DESK_CLIENT_SECRET` | Secret | Key Vault Reference | `<client-secret>` |
| `ZOHO_DESK_REFRESH_TOKEN` | Secret | Key Vault Reference | `<refresh-token>` |
| `ANTHROPIC_API_KEY` | Secret | Key Vault Reference | `sk-ant-...` |
| `BOXIE_API_KEY` | Secret | Key Vault Reference | `<api-key>` |
| `ANTHROPIC_MODEL` | Static | App Setting | `claude-3-5-sonnet-20241022` |
| `NODE_ENV` | Static | App Setting | `production` |

## Next Steps

After successful deployment:

1. **Monitor health:** Check Application Insights dashboard for errors/logs
2. **Test API:** Call endpoints from Postman/curl to verify functionality
3. **Set up alerts:** Configure alerts in Application Insights for errors
4. **Document credentials:** Store Key Vault and App Service details securely
5. **CI/CD integration:** Ensure Azure DevOps pipeline is linked to this App Service

---

**Last Updated:** March 17, 2026
**Related Files:** `infra/main.bicep`, `infra/params/`, `src/config.ts`, `local.settings.json`
