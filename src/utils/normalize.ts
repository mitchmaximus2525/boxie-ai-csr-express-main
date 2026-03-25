/**
 * Normalize API responses to a consistent format
 * Used to standardize responses from different external APIs
 */

export interface NormalizedResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  meta?: {
    total?: number;
    limit?: number;
    offset?: number;
  };
}

/**
 * Normalize array response with pagination
 */
export function normalizeArray<T>(
  items: T[],
  total?: number,
  limit?: number,
  offset?: number
): NormalizedResponse<T[]> {
  return {
    success: true,
    data: items,
    meta: {
      total: total ?? items.length,
      limit,
      offset,
    },
  };
}

/**
 * Normalize single item response
 */
export function normalizeSingle<T>(item: T): NormalizedResponse<T> {
  return {
    success: true,
    data: item,
  };
}

/**
 * Normalize error response
 */
export function normalizeError(
  code: string,
  message: string
): NormalizedResponse<null> {
  return {
    success: false,
    error: {
      code,
      message,
    },
  };
}

/**
 * Transform Zoho Desk ticket to normalized format
 */
export function normalizeZohoTicket(ticket: any): any {
  return {
    id: ticket.ticketNumber || ticket.id,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority || 'normal',
    createdTime: ticket.createdTime,
    modifiedTime: ticket.modifiedTime,
    description: ticket.description?.substring(0, 500),
    contactName: ticket.contactName || `${ticket.firstName} ${ticket.lastName}`.trim(),
    contactEmail: ticket.email,
    departmentName: ticket.departmentName,
    channel: ticket.channel || 'email',
  };
}

/**
 * Transform Zoho KB article to normalized format
 */
export function normalizeZohoKBArticle(article: any): any {
  return {
    id: article.id,
    title: article.title,
    url: article.permalink || article.url,
    excerpt: article.summary || article.excerpt,
    category: article.categoryName,
    status: article.status || 'published',
    lastModified: article.modifiedTime,
  };
}

/**
 * Transform contact to normalized format
 */
export function normalizeContact(contact: any): any {
  return {
    id: contact.id,
    name: `${contact.firstName || ''} ${contact.lastName || ''}`.trim(),
    email: contact.email,
    phone: contact.phone,
    company: contact.accountName,
    createdTime: contact.createdTime,
  };
}
