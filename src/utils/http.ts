import axios, { AxiosInstance, AxiosError } from 'axios';
import { createLogger } from './logger.js';

const logger = createLogger({ module: 'http-client' });

/**
 * Create HTTP client with retry logic and standard headers
 */
export function createHttpClient(
  baseURL: string,
  headers: Record<string, string> = {}
): AxiosInstance {
  const client = axios.create({
    baseURL,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    timeout: 30000,
  });

  // Retry interceptor for failed requests
  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const config = error.config;
      if (!config) {
        return Promise.reject(error);
      }

      // Only retry on specific conditions
      const retryConditions =
        error.response?.status === 429 || // Rate limit
        error.response?.status === 503 || // Service unavailable
        error.response?.status === 504 || // Gateway timeout
        error.code === 'ECONNABORTED' || // Timeout
        error.code === 'ECONNREFUSED'; // Connection refused

      if (!retryConditions) {
        return Promise.reject(error);
      }

      // Retry with exponential backoff
      let retryCount = (config as any).retryCount || 0;
      const maxRetries = 3;

      if (retryCount >= maxRetries) {
        return Promise.reject(error);
      }

      retryCount += 1;
      const delay = Math.pow(2, retryCount) * 1000; // Exponential backoff: 2s, 4s, 8s

      logger.info(
        {
          url: config.url,
          status: error.response?.status,
          retryCount,
          delay,
        },
        'Retrying request'
      );

      (config as any).retryCount = retryCount;

      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(client.request(config));
        }, delay);
      });
    }
  );

  // Request logging interceptor
  client.interceptors.request.use((config) => {
    const url = config.url || '';
    const method = config.method?.toUpperCase() || 'GET';

    logger.debug(
      {
        method,
        url,
        headers: config.headers,
      },
      'HTTP request'
    );

    return config;
  });

  // Response logging interceptor
  client.interceptors.response.use(
    (response) => {
      logger.debug(
        {
          method: response.config.method?.toUpperCase(),
          url: response.config.url,
          status: response.status,
          statusText: response.statusText,
        },
        'HTTP response'
      );

      return response;
    },
    (error: AxiosError) => {
      if (error.response) {
        logger.warn(
          {
            method: error.config?.method?.toUpperCase(),
            url: error.config?.url,
            status: error.response.status,
            statusText: error.response.statusText,
          },
          'HTTP error response'
        );
      } else if (error.request) {
        logger.warn(
          {
            method: error.config?.method?.toUpperCase(),
            url: error.config?.url,
            message: error.message,
          },
          'HTTP request error (no response)'
        );
      } else {
        logger.error({ error: error.message }, 'HTTP client error');
      }

      return Promise.reject(error);
    }
  );

  return client;
}
