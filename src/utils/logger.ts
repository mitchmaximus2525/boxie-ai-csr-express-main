import appInsights from 'applicationinsights';

type LogProperties = Record<string, unknown>;
type LogMethodInput = string | LogProperties;
type LogMethodSecondArg = string | LogProperties | undefined;

const connectionString = process.env.APPLICATIONINSIGHTS_CONNECTION_STRING;

if (connectionString && !appInsights.defaultClient) {
  appInsights.setup(connectionString).start();
}

const client = appInsights.defaultClient;

function toLogPayload(first: LogMethodInput, second?: LogMethodSecondArg): { message: string; properties: LogProperties } {
  if (typeof first === 'string') {
    return {
      message: first,
      properties: typeof second === 'object' && second !== null ? second : {},
    };
  }

  return {
    message: typeof second === 'string' ? second : 'Log event',
    properties: first,
  };
}

function writeConsole(level: 'info' | 'warn' | 'error' | 'debug', message: string, properties: LogProperties): void {
  const consoleMethod = console[level] ?? console.log;
  if (Object.keys(properties).length > 0) {
    consoleMethod(message, properties);
    return;
  }

  consoleMethod(message);
}

function trackTrace(level: 'info' | 'warn' | 'error' | 'debug', message: string, properties: LogProperties): void {
  writeConsole(level, message, properties);
  client?.trackTrace({
    message,
    properties: {
      ...properties,
      level,
    },
  });
}

function trackException(message: string, properties: LogProperties): void {
  const sourceError = properties.error instanceof Error
    ? properties.error
    : new Error(String(properties.error ?? message));

  client?.trackException({
    exception: sourceError,
    properties: {
      ...properties,
      message,
      originalErrorName: sourceError.name,
      originalErrorMessage: sourceError.message,
    },
  });
}

function createBoundLogger(bindings: Record<string, string>) {
  return {
    info(first: LogMethodInput, second?: LogMethodSecondArg): void {
      const { message, properties } = toLogPayload(first, second);
      trackTrace('info', message, { ...bindings, ...properties });
    },
    warn(first: LogMethodInput, second?: LogMethodSecondArg): void {
      const { message, properties } = toLogPayload(first, second);
      trackTrace('warn', message, { ...bindings, ...properties });
    },
    error(first: LogMethodInput, second?: LogMethodSecondArg): void {
      const { message, properties } = toLogPayload(first, second);
      trackTrace('error', message, { ...bindings, ...properties });
      trackException(message, { ...bindings, ...properties });
    },
    debug(first: LogMethodInput, second?: LogMethodSecondArg): void {
      const { message, properties } = toLogPayload(first, second);
      trackTrace('debug', message, { ...bindings, ...properties });
    },
  };
}

export function traceLog(message: string, properties: LogProperties = {}): void {
  trackTrace('info', message, properties);
}

export function errorLog(message: string, properties: LogProperties = {}): void {
  trackTrace('error', message, properties);
  trackException(message, properties);
}

export function insightLog(message: string, properties: LogProperties = {}): void {
  traceLog(message, properties);
  errorLog(message, properties);
}

export const rootLogger = createBoundLogger({});

export function createLogger(bindings: Record<string, string>) {
  return createBoundLogger(bindings);
}