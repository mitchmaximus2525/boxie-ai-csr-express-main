using '../main.bicep'

param location = 'westus'
param environment = 'test'
param functionAppName = 'func-boxie-test'
param appServicePlanName = 'asp-boxie-test'
param appInsightsName = 'appi-boxie-test'
param logAnalyticsName = 'log-boxie-test'
param keyVaultName = 'opttest-kv'

// Existing storage account for Functions host state and content.
param existingStorageAccountName = 'stboxietest01'
param appServicePlanSkuName = 'S1'
param appServicePlanSkuTier = 'Standard'
param alwaysOn = true

param appSettings = {
  AUTH_MODE: 'header'
  AUTH_HEADER_NAME: 'X-API-Key'
  AUTH_QUERY_PARAM: 'key'
  LOG_LEVEL: 'info'
  AI_PROVIDER: 'anthropic'
  AI_ENABLED: 'true'
  AI_MODEL: 'claude-sonnet-4-20250514'
  INTERNAL_DOCS_ENABLED: 'true'
  ZOHO_DESK_KB_ENABLED: 'true'
  ZOHO_DESK_BASE_URL: 'https://desk.zoho.com/api/v1'
  ZOHO_DESK_KB_BASE_URL: 'https://desk.zoho.com/api/v1'
  ZOHO_DESK_ACCOUNTS_URL: 'https://accounts.zoho.com'
  RATE_LIMIT_WINDOW_MS: '60000'
  RATE_LIMIT_MAX_REQUESTS: '60'
  AZURE_OPENAI_API_VERSION: '2024-12-01-preview'
}

param secretNames = {
  boxieApiKey: 'BoxieApiKey'
  zohoOrgId: 'ZohoOrgId'
  zohoClientId: 'ZohoClientId'
  zohoClientSecret: 'ZohoClientSecret'
  zohoRefreshToken: 'ZohoRefreshToken'
  anthropicApiKey: 'AnthropicApiKey'
  azureOpenaiApiKey: 'AzureOpenaiApiKey'
}
