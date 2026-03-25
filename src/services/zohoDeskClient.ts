import { AxiosInstance, AxiosError } from 'axios';
import { config } from '../config.js';
import { createHttpClient } from '../utils/http.js';
import { AppError } from '../middleware/errorHandler.js';
import { cacheManager, cacheKeys, cacheTTL } from '../utils/cache.js';
import { zohoDeskCircuitBreaker } from '../utils/circuitBreaker.js';
import { zohoTokenManager } from './zohoTokenManager.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger({ module: 'zoho-desk-client' });

export interface Ticket {
  id: string;
  subject: string;
  status: string;
  priority?: string;
  departmentId?: string;
  contactId?: string;
  createdTime: string;
  modifiedTime?: string;
  channel?: string;
  description?: string;
  email?: string;
}

export interface Thread {
  id: string;
  direction: string;
  from: string;
  to?: string;
  createdTime: string;
  contentSnippet: string;
  isPublic?: boolean;
}

export interface Contact {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  accountName?: string;
  createdTime?: string;
}

export class ZohoDeskClient {
  private client: AxiosInstance;

  constructor() {
    this.client = createHttpClient(config.zohoBaseUrl, {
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
   * Search tickets by query (with caching and circuit breaker)
   */
  async searchTickets(query: string, status?: string, limit = 20): Promise<Ticket[]> {
    try {
      // Create cache key from query and status
      const cacheKey = cacheKeys.ticketSearch(status ? `${query}:${status}` : query);
      const cached = cacheManager.get<Ticket[]>(cacheKey);
      if (cached) {
        return cached;
      }

      logger.info({ query, status, limit }, 'Searching tickets');

      const params: any = {
        limit,
      };

      // Build search query
      let searchQuery = query;
      if (status) {
        searchQuery += ` status:${status}`;
      }

      // Wrap API call with circuit breaker
      const response = await zohoDeskCircuitBreaker.execute(() =>
        this.client.get('/tickets/search', {
          params: {
            ...params,
            _all: searchQuery,
          },
        })
      );

      const tickets = response.data.data || [];
      logger.info({ count: tickets.length }, 'Tickets retrieved');

      const result = tickets.map((t: any) => ({
        id: t.id,
        subject: t.subject,
        status: t.status,
        priority: t.priority,
        contactId: t.contactId,
        email: t.email,
        createdTime: t.createdTime,
        snippet: t.description?.substring(0, 200),
      }));

      // Cache search results for 10 minutes
      cacheManager.set(cacheKey, result, cacheTTL.search);
      return result;
    } catch (error) {
      this.handleError(error, 'searchTickets');
      throw error;
    }
  }

  /**
   * Get ticket by ID (with caching and circuit breaker)
   */
  async getTicket(ticketId: string): Promise<Ticket> {
    try {
      // Check cache first
      const cacheKey = cacheKeys.ticket(ticketId);
      const cached = cacheManager.get<Ticket>(cacheKey);
      if (cached) {
        return cached;
      }

      logger.info({ ticketId }, 'Getting ticket');

      // Wrap API call with circuit breaker
      const response = await zohoDeskCircuitBreaker.execute(() =>
        this.client.get(`/tickets/${ticketId}`)
      );
      const ticket = response.data;

      const result = {
        id: ticket.id,
        subject: ticket.subject,
        status: ticket.status,
        priority: ticket.priority,
        departmentId: ticket.departmentId,
        contactId: ticket.contactId,
        createdTime: ticket.createdTime,
        modifiedTime: ticket.modifiedTime,
        channel: ticket.channel,
        description: ticket.description,
      };

      // Cache for 5 minutes
      cacheManager.set(cacheKey, result, cacheTTL.ticket);
      return result;
    } catch (error) {
      this.handleError(error, 'getTicket');
      throw error;
    }
  }

  /**
   * Get ticket details (alias for getTicket)
   */
  async getTicketDetails(ticketId: string): Promise<Ticket> {
    return this.getTicket(ticketId);
  }

  /**
   * Get ticket threads/conversations (with caching and circuit breaker)
   */
  async getTicketThread(ticketId: string, limit = 20): Promise<Thread[]> {
    try {
      // Check cache first
      const cacheKey = cacheKeys.ticketThread(ticketId);
      const cached = cacheManager.get<Thread[]>(cacheKey);
      if (cached) {
        return cached;
      }

      logger.info({ ticketId, limit }, 'Getting ticket threads');

      // Wrap API call with circuit breaker
      const response = await zohoDeskCircuitBreaker.execute(() =>
        this.client.get(`/tickets/${ticketId}/threads`, {
          params: { limit },
        })
      );

      const threads = response.data.data || [];
      logger.info({ count: threads.length }, 'Threads retrieved');

      const result = threads.map((t: any) => ({
        id: t.id,
        direction: t.direction,
        from: t.from,
        to: t.to,
        createdTime: t.createdTime,
        contentSnippet: t.summary || t.content?.substring(0, 200),
        isPublic: t.isPublic,
      }));

      // Cache for 5 minutes
      cacheManager.set(cacheKey, result, cacheTTL.ticket);
      return result;
    } catch (error) {
      this.handleError(error, 'getTicketThread');
      throw error;
    }
  }

  /**
   * Get contact by ID (with caching and circuit breaker)
   */
  async getContact(contactId: string): Promise<Contact> {
    try {
      // Check cache first
      const cacheKey = cacheKeys.contact(contactId);
      const cached = cacheManager.get<Contact>(cacheKey);
      if (cached) {
        return cached;
      }

      logger.info({ contactId }, 'Getting contact');

      // Wrap API call with circuit breaker
      const response = await zohoDeskCircuitBreaker.execute(() =>
        this.client.get(`/contacts/${contactId}`)
      );
      const contact = response.data;

      const result = {
        id: contact.id,
        firstName: contact.firstName,
        lastName: contact.lastName,
        email: contact.email,
        phone: contact.phone,
        accountName: contact.accountName,
        createdTime: contact.createdTime,
      };

      // Cache for 15 minutes (contacts rarely change)
      cacheManager.set(cacheKey, result, cacheTTL.contact);
      return result;
    } catch (error) {
      this.handleError(error, 'getContact');
      throw error;
    }
  }

  /**
   * Handle Zoho API errors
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
        'Zoho Desk API error'
      );

      throw new AppError(
        status || 500,
        'ZOHO_API_ERROR',
        data?.message || error.message || 'Error communicating with Zoho Desk',
        {
          operation,
          status,
          upstream: data,
        }
      );
    }

    logger.error({ operation, error }, 'Unexpected error in Zoho Desk client');
    throw error;
  }
}

// Singleton instance
export const zohoDeskClient = new ZohoDeskClient();
