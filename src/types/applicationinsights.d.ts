declare module 'applicationinsights' {
  export interface TelemetryClient {
    trackTrace(input: {
      message: string;
      properties?: Record<string, unknown>;
    }): void;
    trackException(input: {
      exception: Error;
      properties?: Record<string, unknown>;
    }): void;
  }

  interface AppInsightsModule {
    defaultClient?: TelemetryClient;
    setup(connectionString?: string): {
      start(): void;
    };
  }

  const appInsights: AppInsightsModule;
  export default appInsights;
}