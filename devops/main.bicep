targetScope = 'resourceGroup'

@description('Azure region for all resources')
param location string = resourceGroup().location

@description('Environment short name, for example stage or prod')
@allowed([
  'test'
  'prod'
])
param environment string

@description('Function App name')
param functionAppName string

@description('App Service plan name used for the Function App')
param appServicePlanName string

@description('Application Insights resource name')
param appInsightsName string

@description('Log Analytics workspace name')
param logAnalyticsName string

@description('Existing Key Vault name containing application secrets')
param keyVaultName string

@description('Existing storage account name used by Azure Functions runtime')
param existingStorageAccountName string

@description('Azure Functions runtime version')
param functionsExtensionVersion string = '~4'

@description('Node runtime version for linuxFxVersion. Keep in sync with app code.')
param linuxFxVersion string = 'NODE|22'

@description('App Service plan SKU name (Y1 for consumption, EP1/EP2 for premium)')
param appServicePlanSkuName string = 'Y1'

@description('App Service plan SKU tier')
param appServicePlanSkuTier string = 'Dynamic'

@description('Whether to set alwaysOn on the Function App')
param alwaysOn bool = false

@description('Non-secret application settings')
param appSettings object = {}

@description('Key Vault secret names used for Key Vault references in app settings')
param secretNames object

resource existingStorageAccount 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: existingStorageAccountName
}

resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: keyVaultName
}

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsName
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
    features: {
      searchVersion: 1
      enableLogAccessUsingOnlyResourcePermissions: true
    }
  }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: appInsightsName
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
  }
}

resource functionPlan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: appServicePlanName
  location: location
  kind: 'functionapp'
  sku: {
    name: appServicePlanSkuName
    tier: appServicePlanSkuTier
  }
  properties: {
    reserved: true
  }
}

var keyVaultUri = 'https://${keyVault.name}.${az.environment().suffixes.keyvaultDns}'

var baseSettings = [
  {
    name: 'FUNCTIONS_EXTENSION_VERSION'
    value: functionsExtensionVersion
  }
  {
    name: 'FUNCTIONS_WORKER_RUNTIME'
    value: 'node'
  }
  {
    name: 'WEBSITE_RUN_FROM_PACKAGE'
    value: '1'
  }
  {
    name: 'WEBSITES_ENABLE_APP_SERVICE_STORAGE'
    value: 'true'
  }
  {
    name: 'APPINSIGHTS_INSTRUMENTATIONKEY'
    value: appInsights.properties.InstrumentationKey
  }
  {
    name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
    value: appInsights.properties.ConnectionString
  }
  {
    name: 'AzureWebJobsStorage'
    value: 'DefaultEndpointsProtocol=https;AccountName=${existingStorageAccount.name};EndpointSuffix=${az.environment().suffixes.storage};AccountKey=${existingStorageAccount.listKeys().keys[0].value}'
  }
  {
    name: 'AZURE_FUNCTIONS_ENVIRONMENT'
    value: environment == 'prod' ? 'Production' : 'Staging'
  }
  {
    name: 'NODE_ENV'
    value: 'production'
  }
]

var kvReferenceSettings = [
  {
    name: 'BOXIE_API_KEY'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.boxieApiKey})'
  }
  {
    name: 'ZOHO_DESK_ORG_ID'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.zohoOrgId})'
  }
  {
    name: 'ZOHO_DESK_CLIENT_ID'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.zohoClientId})'
  }
  {
    name: 'ZOHO_DESK_CLIENT_SECRET'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.zohoClientSecret})'
  }
  {
    name: 'ZOHO_DESK_REFRESH_TOKEN'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.zohoRefreshToken})'
  }
  {
    name: 'ANTHROPIC_API_KEY'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.anthropicApiKey})'
  }
  {
    name: 'AZURE_OPENAI_API_KEY'
    value: '@Microsoft.KeyVault(SecretUri=${keyVaultUri}/secrets/${secretNames.azureOpenaiApiKey})'
  }
]

var additionalAppSettings = [for key in objectKeys(appSettings): {
    name: key
    value: string(appSettings[key])
  }]

var appSettingsArray = concat(baseSettings, kvReferenceSettings, additionalAppSettings)

resource functionApp 'Microsoft.Web/sites@2023-12-01' = {
  name: functionAppName
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: functionPlan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: linuxFxVersion
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      alwaysOn: alwaysOn
      appSettings: appSettingsArray
    }
    keyVaultReferenceIdentity: 'SystemAssigned'
  }
}

resource kvRoleAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, functionApp.id, 'KeyVaultSecretsUser')
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

output functionAppName string = functionApp.name
output functionAppHostName string = functionApp.properties.defaultHostName
output functionAppIdentityPrincipalId string = functionApp.identity.principalId
output functionPlanId string = functionPlan.id
output appInsightsConnectionString string = appInsights.properties.ConnectionString
output keyVaultId string = keyVault.id
output logAnalyticsWorkspaceId string = logAnalytics.id
