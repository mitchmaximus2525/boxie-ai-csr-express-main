import { Logger } from '../utils/logger.js';
import { zohoDeskClient } from '../../services/zohoDeskClient.js';
import { zohoKBClient } from '../../services/zohoKBClient.js';

const logger = new Logger('smartSupportSearch');

export interface SearchResult {
  id: string;
  title: string;
  type: 'ticket' | 'kb' | 'contact';
  relevance: number;
  snippet: string;
}

/**
 * Smart Support Search
 * Uses semantic similarity to find relevant tickets, KB articles, and contacts
 * Currently uses simple text matching; can be enhanced with ML models
 */
export class SmartSupportSearch {
  /**
   * Search across tickets, KB, and contacts
   */
  async search(query: string, limit = 10): Promise<SearchResult[]> {
    try {
      logger.info('Smart support search', { query, limit });

      const results: SearchResult[] = [];

      // Search tickets
      try {
        const tickets = await zohoDeskClient.searchTickets(query, undefined, limit / 2);
        results.push(
          ...tickets.map((ticket) => ({
            id: ticket.id,
            title: ticket.subject,
            type: 'ticket' as const,
            relevance: 0.8,
            snippet: ticket.description?.substring(0, 150) || '',
          }))
        );
      } catch (error) {
        logger.warn('Error searching tickets', { error });
      }

      // Search KB
      try {
        const articles = await zohoKBClient.searchArticles(query, limit / 2);
        results.push(
          ...articles.map((article) => ({
            id: article.id,
            title: article.title,
            type: 'kb' as const,
            relevance: 0.85,
            snippet: article.excerpt || '',
          }))
        );
      } catch (error) {
        logger.warn('Error searching KB', { error });
      }

      // Sort by relevance and return top K
      return results
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, limit);
    } catch (error) {
      logger.error('Error in smart support search', error);
      throw error;
    }
  }

  /**
   * Find similar resolved tickets using semantic similarity
   */
  async findSimilarResolved(query: string, limit = 5): Promise<SearchResult[]> {
    try {
      logger.info('Finding similar resolved tickets', { query, limit });

      // In production, this would use embedding similarity or ML-based similarity
      // For now, use basic text search on resolved tickets
      const resolvedTickets = await zohoDeskClient.searchTickets(query, 'resolved', limit);

      return resolvedTickets.map((ticket) => ({
        id: ticket.id,
        title: ticket.subject,
        type: 'ticket' as const,
        relevance: 0.8,
        snippet: ticket.description?.substring(0, 200) || '',
      }));
    } catch (error) {
      logger.error('Error finding similar resolved tickets', error);
      throw error;
    }
  }
}

export const smartSupportSearch = new SmartSupportSearch();
