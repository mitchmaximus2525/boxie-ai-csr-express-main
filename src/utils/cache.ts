import NodeCache from 'node-cache';
import { createLogger } from './logger.js';

const logger = createLogger({ module: 'cache' });

/**
 * Application-wide cache with TTL support
 * Uses node-cache for in-memory caching
 */
class CacheManager {
  private cache: NodeCache;

  constructor() {
    // stdTTL: 300s (5 min) default, checkperiod: 60s cleanup interval
    this.cache = new NodeCache({ stdTTL: 300, checkperiod: 60 });
  }

  /**
   * Get value from cache
   */
  get<T>(key: string): T | undefined {
    const value = this.cache.get<T>(key);
    if (value) {
      logger.debug({ key }, 'Cache hit');
    }
    return value;
  }

  /**
   * Set value in cache with optional TTL
   */
  set<T>(key: string, value: T, ttl?: number): boolean {
    logger.debug({ key, ttl }, 'Cache set');
    return this.cache.set(key, value, ttl || 300);
  }

  /**
   * Delete value from cache
   */
  del(key: string | string[]): number {
    logger.debug({ key }, 'Cache delete');
    return this.cache.del(key);
  }

  /**
   * Clear entire cache
   */
  flush(): void {
    logger.info('Cache flushed');
    this.cache.flushAll();
  }

  /**
   * Get cache stats
   */
  getStats() {
    return this.cache.getStats();
  }
}

// Singleton instance
export const cacheManager = new CacheManager();

/**
 * Cache key builders for consistency
 */
export const cacheKeys = {
  ticket: (id: string) => `ticket:${id}`,
  ticketSearch: (query: string) => `ticket:search:${query}`,
  ticketThread: (ticketId: string) => `ticket:thread:${ticketId}`,
  contact: (id: string) => `contact:${id}`,
  kbArticle: (id: string) => `kb:article:${id}`,
  kbSearch: (query: string) => `kb:search:${query}`,
  internalDoc: (id: string) => `doc:${id}`,
  internalDocSearch: (query: string) => `doc:search:${query}`,
};

/**
 * Default TTL values (in seconds)
 */
export const cacheTTL = {
  ticket: 5 * 60, // 5 minutes - tickets change frequently
  contact: 15 * 60, // 15 minutes - contacts rarely change
  kbArticle: 60 * 60, // 1 hour - KB articles change less frequently
  internalDoc: 30 * 60, // 30 minutes - internal docs change periodically
  search: 10 * 60, // 10 minutes - search results
};
