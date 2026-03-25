import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createLogger } from './utils/logger.js';

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const logger = createLogger({ module: 'config' });

type ConfigSource = 'process.env' | 'local.settings.json';

type ResolvedEnvValue = {
  envName?: string;
  source?: ConfigSource;
  value?: string;
};

type RawConfig = {
  port: string | number | undefined;
  logLevel: string | undefined;
  nodeEnv: string | undefined;
  boxieApiKey: string | undefined;
  authMode: string | undefined;
  authQueryParam: string | undefined;
  authHeaderName: string | undefined;
  zohoBaseUrl: string | undefined;
  zohoOrgId: string | undefined;
  zohoAccessToken: string | undefined;
  zohoClientId: string | undefined;
  zohoClientSecret: string | undefined;
  zohoRefreshToken: string | undefined;
  zohoAccountsUrl: string | undefined;
  zohoKBEnabled: string | undefined;
  zohoKBBaseUrl: string | undefined;
  internalDocsEnabled: string | undefined;
  rateLimitWindowMs: string | undefined;
  rateLimitMaxRequests: string | undefined;
  anthropicApiKey: string | undefined;
  aiProvider: string | undefined;
  aiModel: string | undefined;
  aiEnabled: string | undefined;
  azureOpenaiApiKey: string | undefined;
  azureOpenaiEndpoint: string | undefined;
  azureOpenaiDeployment: string | undefined;
  azureOpenaiApiVersion: string | undefined;
  mockMode: string | undefined;
};

const envValueSources = new Map<string, ConfigSource>();

function isPlaceholderValue(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }

  const normalised = value.trim().toLowerCase();
  return normalised.startsWith('<set in ') || normalised.startsWith('replace-with-');
}

function normalizeEnvValue(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmedValue = value.trim();
  if (!trimmedValue || isPlaceholderValue(trimmedValue)) {
    return undefined;
  }

  return trimmedValue;
}

function resolveEnvInfo(envNames: string[]): ResolvedEnvValue {
  for (const envName of envNames) {
    const value = normalizeEnvValue(process.env[envName]);
    if (value !== undefined) {
      return {
        envName,
        source: envValueSources.get(envName) ?? 'process.env',
        value,
      };
    }
  }

  return {};
}

function resolveEnvValue(envNames: string[]): string | undefined {
  return resolveEnvInfo(envNames).value;
}

function normalizeNodeEnv(value: string | undefined): string | undefined {
  if (value === 'test') {
    return 'staging';
  }

  return value;
}

function loadLocalSettings(protectedKeys: Set<string>): void {
  const filePath = path.join(projectRoot, 'local.settings.json');

  if (!fs.existsSync(filePath)) {
    return;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      Values?: Record<string, string>;
    };
    const values = parsed.Values;

    if (!values || typeof values !== 'object') {
      return;
    }

    Object.entries(values).forEach(([key, value]) => {
      if (!key || value === undefined || value === null) {
        return;
      }

      if (isPlaceholderValue(value)) {
        return;
      }

      if (!protectedKeys.has(key)) {
        process.env[key] = String(value);
        envValueSources.set(key, 'local.settings.json');
      }
    }); 
  } catch (error) {
    logger.error({ error }, 'Failed to load local.settings.json');
  }
}

Object.keys(process.env).forEach((key) => {
  envValueSources.set(key, 'process.env');
});

const protectedEnvKeys = new Set(Object.keys(process.env));
loadLocalSettings(protectedEnvKeys);

const configSchema = z.object({
  // Server
  port: z.coerce.number().default(9000),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  nodeEnv: z.enum(['staging', 'production']).default('staging'),

  // Authentication
  boxieApiKey: z.string().min(1, 'BOXIE_API_KEY is required'),
  authMode: z.enum(['query', 'header']).default('query'),
  authQueryParam: z.string().default('key'),
  authHeaderName: z.string().default('X-API-Key'),

  // Zoho Desk
  zohoBaseUrl: z.string().url().default('https://desk.zoho.com/api/v1'),
  zohoOrgId: z.string().min(1, 'ZOHO_DESK_ORG_ID is required'),
  zohoAccessToken: z.string().optional(),

  // Zoho OAuth refresh-token credentials (auto-renew mode)
  zohoClientId: z.string().optional(),
  zohoClientSecret: z.string().optional(),
  zohoRefreshToken: z.string().optional(),
  zohoAccountsUrl: z.string().url().optional(),

  // Zoho Knowledge Base
  zohoKBEnabled: z.coerce.boolean().default(true),
  zohoKBBaseUrl: z.string().url().default('https://desk.zoho.com/api/v1'),

  // Internal Docs
  internalDocsEnabled: z.coerce.boolean().default(true),

  // Rate Limiting
  rateLimitWindowMs: z.coerce.number().default(60000),
  rateLimitMaxRequests: z.coerce.number().default(60),

  // AI / LLM
  aiProvider: z.enum(['anthropic', 'azure_openai']).default('anthropic'),
  anthropicApiKey: z.string().optional(),
  aiModel: z.string().default('claude-sonnet-4-20250514'),
  aiEnabled: z.coerce.boolean().default(true),

  // Azure OpenAI
  azureOpenaiApiKey: z.string().optional(),
  azureOpenaiEndpoint: z.string().url().optional(),
  azureOpenaiDeployment: z.string().optional(),
  azureOpenaiApiVersion: z.string().default('2024-12-01-preview'),

  // Mock Mode
  mockMode: z.coerce.boolean().default(false),
}).superRefine((data, ctx) => {
  const hasStaticZohoToken = Boolean(data.zohoAccessToken);
  const hasZohoRefreshFlow = Boolean(data.zohoClientId && data.zohoClientSecret && data.zohoRefreshToken);

  if (!hasStaticZohoToken && !hasZohoRefreshFlow) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['zohoAccessToken'],
      message: 'Provide ZOHO_DESK_ACCESS_TOKEN or all of ZOHO_DESK_CLIENT_ID, ZOHO_DESK_CLIENT_SECRET, ZOHO_DESK_REFRESH_TOKEN',
    });
  }

  if (data.aiProvider === 'anthropic' && !data.anthropicApiKey) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['anthropicApiKey'],
      message: 'ANTHROPIC_API_KEY is required when AI_PROVIDER=anthropic',
    });
  }

  if (data.aiProvider === 'azure_openai') {
    if (!data.azureOpenaiApiKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['azureOpenaiApiKey'],
        message: 'AZURE_OPENAI_API_KEY is required when AI_PROVIDER=azure_openai',
      });
    }

    if (!data.azureOpenaiEndpoint) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['azureOpenaiEndpoint'],
        message: 'AZURE_OPENAI_ENDPOINT is required when AI_PROVIDER=azure_openai',
      });
    }

    if (!data.azureOpenaiDeployment) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['azureOpenaiDeployment'],
        message: 'AZURE_OPENAI_DEPLOYMENT is required when AI_PROVIDER=azure_openai',
      });
    }
  }
});

export type Config = z.infer<typeof configSchema>;

const configKeyToEnvVars: Record<string, string[]> = {
  port: ['FUNCTIONS_CUSTOMHANDLER_PORT', 'PORT', 'WEBSITES_PORT', 'X_ZOHO_CATALYST_LISTEN_PORT'],
  logLevel: ['LOG_LEVEL'],
  nodeEnv: ['NODE_ENV'],
  boxieApiKey: ['BOXIE_API_KEY'],
  authMode: ['AUTH_MODE'],
  authQueryParam: ['AUTH_QUERY_PARAM'],
  authHeaderName: ['AUTH_HEADER_NAME'],
  zohoBaseUrl: ['ZOHO_DESK_BASE_URL'],
  zohoOrgId: ['ZOHO_DESK_ORG_ID'],
  zohoAccessToken: ['ZOHO_DESK_ACCESS_TOKEN'],
  zohoClientId: ['ZOHO_DESK_CLIENT_ID'],
  zohoClientSecret: ['ZOHO_DESK_CLIENT_SECRET'],
  zohoRefreshToken: ['ZOHO_DESK_REFRESH_TOKEN'],
  zohoAccountsUrl: ['ZOHO_DESK_ACCOUNTS_URL'],
  zohoKBEnabled: ['ZOHO_DESK_KB_ENABLED'],
  zohoKBBaseUrl: ['ZOHO_DESK_KB_BASE_URL'],
  internalDocsEnabled: ['INTERNAL_DOCS_ENABLED'],
  rateLimitWindowMs: ['RATE_LIMIT_WINDOW_MS'],
  rateLimitMaxRequests: ['RATE_LIMIT_MAX_REQUESTS'],
  anthropicApiKey: ['ANTHROPIC_API_KEY'],
  aiProvider: ['AI_PROVIDER'],
  aiModel: ['AI_MODEL'],
  aiEnabled: ['AI_ENABLED'],
  azureOpenaiApiKey: ['AZURE_OPENAI_API_KEY'],
  azureOpenaiEndpoint: ['AZURE_OPENAI_ENDPOINT'],
  azureOpenaiDeployment: ['AZURE_OPENAI_DEPLOYMENT'],
  azureOpenaiApiVersion: ['AZURE_OPENAI_API_VERSION'],
  mockMode: ['MOCK_MODE']
};

const configKeyToEnvRequirement: Record<string, string> = {
  port: 'FUNCTIONS_CUSTOMHANDLER_PORT|PORT|WEBSITES_PORT|X_ZOHO_CATALYST_LISTEN_PORT',
  logLevel: 'LOG_LEVEL',
  nodeEnv: 'NODE_ENV',
  boxieApiKey: 'BOXIE_API_KEY',
  authMode: 'AUTH_MODE',
  authQueryParam: 'AUTH_QUERY_PARAM',
  authHeaderName: 'AUTH_HEADER_NAME',
  zohoBaseUrl: 'ZOHO_DESK_BASE_URL',
  zohoOrgId: 'ZOHO_DESK_ORG_ID',
  zohoAccessToken: 'ZOHO_DESK_ACCESS_TOKEN',
  zohoClientId: 'ZOHO_DESK_CLIENT_ID',
  zohoClientSecret: 'ZOHO_DESK_CLIENT_SECRET',
  zohoRefreshToken: 'ZOHO_DESK_REFRESH_TOKEN',
  zohoAccountsUrl: 'ZOHO_DESK_ACCOUNTS_URL',
  zohoKBEnabled: 'ZOHO_DESK_KB_ENABLED',
  zohoKBBaseUrl: 'ZOHO_DESK_KB_BASE_URL',
  internalDocsEnabled: 'INTERNAL_DOCS_ENABLED',
  rateLimitWindowMs: 'RATE_LIMIT_WINDOW_MS',
  rateLimitMaxRequests: 'RATE_LIMIT_MAX_REQUESTS',
  anthropicApiKey: 'ANTHROPIC_API_KEY',
  aiProvider: 'AI_PROVIDER',
  aiModel: 'AI_MODEL',
  aiEnabled: 'AI_ENABLED',
  azureOpenaiApiKey: 'AZURE_OPENAI_API_KEY',
  azureOpenaiEndpoint: 'AZURE_OPENAI_ENDPOINT',
  azureOpenaiDeployment: 'AZURE_OPENAI_DEPLOYMENT',
  azureOpenaiApiVersion: 'AZURE_OPENAI_API_VERSION',
  mockMode: 'MOCK_MODE'
};

function getEnvRequirementForPath(pathParts: Array<string | number>): string | undefined {
  const key = pathParts[0];
  if (typeof key !== 'string') {
    return undefined;
  }
  return configKeyToEnvRequirement[key];
}

function isMissingValueIssue(issue: z.ZodIssue): boolean {
  if (issue.code === z.ZodIssueCode.invalid_type) {
    return issue.received === 'undefined' || issue.received === 'null';
  }

  if (issue.code === z.ZodIssueCode.too_small) {
    return issue.type === 'string' || issue.type === 'array';
  }

  return false;
}

function buildRawConfig(): RawConfig {
  return {
    port: resolveEnvValue(['PORT', 'WEBSITES_PORT', 'X_ZOHO_CATALYST_LISTEN_PORT']),
    logLevel: resolveEnvValue(['LOG_LEVEL']),
    nodeEnv: normalizeNodeEnv(resolveEnvValue(['NODE_ENV'])),
    boxieApiKey: resolveEnvValue(['BOXIE_API_KEY']),
    authMode: resolveEnvValue(['AUTH_MODE']),
    authQueryParam: resolveEnvValue(['AUTH_QUERY_PARAM']),
    authHeaderName: resolveEnvValue(['AUTH_HEADER_NAME']),
    zohoBaseUrl: resolveEnvValue(['ZOHO_DESK_BASE_URL']),
    zohoOrgId: resolveEnvValue(['ZOHO_DESK_ORG_ID']),
    zohoAccessToken: resolveEnvValue(['ZOHO_DESK_ACCESS_TOKEN']),
    zohoClientId: resolveEnvValue(['ZOHO_DESK_CLIENT_ID']),
    zohoClientSecret: resolveEnvValue(['ZOHO_DESK_CLIENT_SECRET']),
    zohoRefreshToken: resolveEnvValue(['ZOHO_DESK_REFRESH_TOKEN']),
    zohoAccountsUrl: resolveEnvValue(['ZOHO_DESK_ACCOUNTS_URL']),
    zohoKBEnabled: resolveEnvValue(['ZOHO_DESK_KB_ENABLED']),
    zohoKBBaseUrl: resolveEnvValue(['ZOHO_DESK_KB_BASE_URL']),
    internalDocsEnabled: resolveEnvValue(['INTERNAL_DOCS_ENABLED']),
    rateLimitWindowMs: resolveEnvValue(['RATE_LIMIT_WINDOW_MS']),
    rateLimitMaxRequests: resolveEnvValue(['RATE_LIMIT_MAX_REQUESTS']),
    anthropicApiKey: resolveEnvValue(['ANTHROPIC_API_KEY']),
    aiProvider: resolveEnvValue(['AI_PROVIDER']),
    aiModel: resolveEnvValue(['AI_MODEL']),
    aiEnabled: resolveEnvValue(['AI_ENABLED']),
    azureOpenaiApiKey: resolveEnvValue(['AZURE_OPENAI_API_KEY']),
    azureOpenaiEndpoint: resolveEnvValue(['AZURE_OPENAI_ENDPOINT']),
    azureOpenaiDeployment: resolveEnvValue(['AZURE_OPENAI_DEPLOYMENT']),
    azureOpenaiApiVersion: resolveEnvValue(['AZURE_OPENAI_API_VERSION']),
    mockMode: resolveEnvValue(['MOCK_MODE']),
  };
}

function logResolvedConfigSources(rawConfig: RawConfig): void {
  const trackedFields: Array<keyof RawConfig> = [
    'boxieApiKey',
    'zohoBaseUrl',
    'zohoOrgId',
    'zohoAccessToken',
    'zohoClientId',
    'zohoClientSecret',
    'zohoRefreshToken',
    'anthropicApiKey',
    'azureOpenaiApiKey',
    'azureOpenaiEndpoint',
    'azureOpenaiDeployment',
    'aiProvider'
  ];

  const sourceCounts: Record<ConfigSource, number> = {
    'process.env': 0,
    'local.settings.json': 0,
  };
  const usedEnvNames = new Set<string>();

  trackedFields.forEach((fieldName) => {
    if (!rawConfig[fieldName]) {
      return;
    }

    const envInfo = resolveEnvInfo(configKeyToEnvVars[fieldName]);
    if (!envInfo.envName || usedEnvNames.has(envInfo.envName) || !envInfo.source) {
      return;
    }

    usedEnvNames.add(envInfo.envName);
    sourceCounts[envInfo.source] += 1;
  });

  const configSources = Object.entries(sourceCounts)
    .filter(([, count]) => count > 0)
    .map(([source, count]) => `${source}:${count}`)
    .join(', ');

  logger.info(
    {
      nodeEnv: rawConfig.nodeEnv ?? 'staging',
      aiProvider: rawConfig.aiProvider ?? 'anthropic',
      configSources: configSources || 'none',
      localConfigLoaded: sourceCounts['local.settings.json'] > 0,
      azureEnvLoaded: sourceCounts['process.env'] > 0,
    },
    'Resolved configuration sources'
  );
}

function loadConfig(): Config {
  const rawConfig = buildRawConfig();
  logResolvedConfigSources(rawConfig);

  try {
    return configSchema.parse(rawConfig);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const missingEnvVars = new Set<string>();
      const invalidEnvVars = new Set<string>();

      error.errors.forEach((err) => {
        const envRequirement = getEnvRequirementForPath(err.path);

        if (envRequirement) {
          if (isMissingValueIssue(err)) {
            missingEnvVars.add(envRequirement);
          } else {
            invalidEnvVars.add(envRequirement);
          }
        }

        logger.error(
          {
            path: err.path.join('.'),
            message: err.message,
          },
          'Configuration validation error'
        );
      });

      const hasStaticToken = Boolean(rawConfig.zohoAccessToken);
      const hasRefreshCreds = Boolean(rawConfig.zohoClientId && rawConfig.zohoClientSecret && rawConfig.zohoRefreshToken);

      if (!hasStaticToken && !hasRefreshCreds) {
        if (!rawConfig.zohoAccessToken) {
          missingEnvVars.add('ZOHO_DESK_ACCESS_TOKEN');
        }
        if (!rawConfig.zohoClientId) {
          missingEnvVars.add('ZOHO_DESK_CLIENT_ID');
        }
        if (!rawConfig.zohoClientSecret) {
          missingEnvVars.add('ZOHO_DESK_CLIENT_SECRET');
        }
        if (!rawConfig.zohoRefreshToken) {
          missingEnvVars.add('ZOHO_DESK_REFRESH_TOKEN');
        }
      }

      if (rawConfig.aiProvider === 'anthropic' && !rawConfig.anthropicApiKey) {
        missingEnvVars.add('ANTHROPIC_API_KEY');
      }

      if (rawConfig.aiProvider === 'azure_openai') {
        if (!rawConfig.azureOpenaiApiKey) {
          missingEnvVars.add('AZURE_OPENAI_API_KEY');
        }
        if (!rawConfig.azureOpenaiEndpoint) {
          missingEnvVars.add('AZURE_OPENAI_ENDPOINT');
        }
        if (!rawConfig.azureOpenaiDeployment) {
          missingEnvVars.add('AZURE_OPENAI_DEPLOYMENT');
        }
      }

      logger.error({ issues: error.errors }, 'Configuration validation failed');

      const details: string[] = [];
      if (missingEnvVars.size > 0) {
        details.push(`missing: ${Array.from(missingEnvVars).sort().join(', ')}`);
      }
      if (invalidEnvVars.size > 0) {
        details.push(`invalid: ${Array.from(invalidEnvVars).sort().join(', ')}`);
      }

      const detailMessage = details.length > 0 ? ` (${details.join(' | ')})` : '';
      throw new Error(`Invalid configuration${detailMessage}`);
    }
    throw error;
  }
}

export const config = loadConfig();
