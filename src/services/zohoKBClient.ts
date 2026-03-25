import { AxiosInstance, AxiosError } from 'axios';
import { config } from '../config.js';
import { createHttpClient } from '../utils/http.js';
import { AppError } from '../middleware/errorHandler.js';
import { cacheManager, cacheKeys, cacheTTL } from '../utils/cache.js';
import { zohoKBCircuitBreaker } from '../utils/circuitBreaker.js';
import { zohoTokenManager } from './zohoTokenManager.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger({ module: 'zoho-kb-client' });

export interface KBArticle {
  id: string;
  title: string;
  excerpt?: string;
  lastModifiedTime?: string;
  url?: string;
  bodyHtml?: string;
  bodyText?: string;
}

export class ZohoKBClient {
  private client: AxiosInstance;

  constructor() {
    this.client = createHttpClient(config.zohoKBBaseUrl, {
      orgId: config.zohoOrgId,
    });

    // Dynamic auth: inject a fresh access token before every request
    this.client.interceptors.request.use(async (reqConfig) => {
      const token = await zohoTokenManager.getAccessToken();
      reqConfig.headers.Authorization = `Zoho-oauthtoken ${token}`;
      return reqConfig;
    });
  }

  /**
   * Search knowledge base articles (with caching)
   */
  async searchArticles(queryOrOptions: string | { query?: string; category?: string; status?: string; limit?: number; offset?: number }, limit?: number): Promise<KBArticle[]> {
    try {
      let query = '';
      let effectiveLimit = limit || 10;

      if (typeof queryOrOptions === 'string') {
        query = queryOrOptions;
      } else {
        query = queryOrOptions.query || '';
        effectiveLimit = queryOrOptions.limit || limit || 10;
      }

      // Check cache first
      const cacheKey = cacheKeys.kbSearch(query);
      const cached = cacheManager.get<KBArticle[]>(cacheKey);
      if (cached) {
        return cached;
      }

      logger.info({ query, effectiveLimit }, 'Searching KB articles');

      // Zoho /articles/search does NOT accept any text-search query params.
      // We fetch all articles and filter client-side by title/excerpt.
      const response = await zohoKBCircuitBreaker.execute(() =>
        this.client.get('/articles/search')
      );

      let articles = response.data.data || [];

      // Client-side text filtering if a query was provided
      if (query) {
        const lowerQuery = query.toLowerCase();
        articles = articles.filter((a: any) => {
          const title = (a.title || '').toLowerCase();
          const summary = (a.summary || a.excerpt || '').toLowerCase();
          return title.includes(lowerQuery) || summary.includes(lowerQuery);
        });
      }

      logger.info({ total: response.data.data?.length, matched: articles.length }, 'Articles retrieved');

      const result = articles.slice(0, effectiveLimit).map((a: any) => ({
        id: a.id,
        title: a.title,
        excerpt: a.summary || a.excerpt,
        lastModifiedTime: a.modifiedTime,
        url: a.permalink,
      }));

      // Cache search results for 10 minutes
      cacheManager.set(cacheKey, result, cacheTTL.search);
      return result;
    } catch (error) {
      this.handleError(error, 'searchArticles');
      throw error;
    }
  }

  /**
   * Get article by ID (with caching and circuit breaker)
   */
  async getArticle(articleId: string): Promise<KBArticle> {
    try {
      // Check cache first
      const cacheKey = cacheKeys.kbArticle(articleId);
      const cached = cacheManager.get<KBArticle>(cacheKey);
      if (cached) {
        return cached;
      }

      logger.info({ articleId }, 'Getting KB article');

      // Wrap API call with circuit breaker
      const response = await zohoKBCircuitBreaker.execute(() =>
        this.client.get(`/articles/${articleId}`)
      );
      const article = response.data;

      const result = {
        id: article.id,
        title: article.title,
        bodyHtml: article.answer,
        bodyText: article.plainText,
        url: article.permalink,
        lastModifiedTime: article.modifiedTime,
      };

      // Cache for 1 hour (KB articles change infrequently)
      cacheManager.set(cacheKey, result, cacheTTL.kbArticle);
      return result;
    } catch (error) {
      this.handleError(error, 'getArticle');
      throw error;
    }
  }

  /**
   * Handle Zoho KB API errors
   */
  private handleError(error: unknown, operation: string): never {
    if (error instanceof AxiosError) {
      const status = error.response?.status;
      const data = error.response?.data;

      logger.error(
        {
          operation,
          status,
          message: error.message,
          data,
        },
        'Zoho KB API error'
      );

      throw new AppError(
        status || 500,
        'ZOHO_KB_API_ERROR',
        data?.message || error.message || 'Error communicating with Zoho Knowledge Base',
        {
          operation,
          status,
          upstream: data,
        }
      );
    }

    logger.error({ operation, error }, 'Unexpected error in Zoho KB client');
    throw error;
  }
}

// Singleton instance
export const zohoKBClient = new ZohoKBClient();
