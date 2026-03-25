/**
 * Sanitize sensitive data from objects for logging
 * Removes or masks: passwords, tokens, API keys, PII
 */
export function sanitize(obj: any, depth = 0): any {
  if (depth > 10) return '[Max depth exceeded]';
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;

  const sensitiveKeys = [
    'password',
    'token',
    'accessToken',
    'apiKey',
    'secret',
    'authorization',
    'auth',
    'creditCard',
    'ssn',
    'email',
    'phone',
    'apiSecret',
    'privateKey',
    'zohoAccessToken',
  ];

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitize(item, depth + 1));
  }

  const sanitized: any = {};

  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const value = obj[key];
      const lowerKey = key.toLowerCase();

      // Check if key is sensitive
      if (sensitiveKeys.some((sensitive) => lowerKey.includes(sensitive))) {
        if (typeof value === 'string' && value.length > 0) {
          // Show first 3 and last 3 characters, mask the rest
          if (value.length > 6) {
            sanitized[key] = value.substring(0, 3) + '***' + value.substring(value.length - 3);
          } else {
            sanitized[key] = '***';
          }
        } else if (value) {
          sanitized[key] = '[REDACTED]';
        } else {
          sanitized[key] = value;
        }
      } else if (typeof value === 'object') {
        sanitized[key] = sanitize(value, depth + 1);
      } else {
        sanitized[key] = value;
      }
    }
  }

  return sanitized;
}

/**
 * Extract sanitized header object for logging
 */
export function sanitizeHeaders(headers: Record<string, any>): Record<string, any> {
  const sensitiveHeaders = [
    'authorization',
    'cookie',
    'x-api-key',
    'x-auth-token',
    'x-access-token',
  ];

  const sanitized: Record<string, any> = {};

  for (const key in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, key)) {
      const lowerKey = key.toLowerCase();

      if (sensitiveHeaders.some((sensitive) => lowerKey.includes(sensitive))) {
        const value = headers[key];
        if (typeof value === 'string' && value.length > 0) {
          sanitized[key] = value.substring(0, 3) + '***' + (value.length > 3 ? value.substring(value.length - 3) : '');
        } else {
          sanitized[key] = '[REDACTED]';
        }
      } else {
        sanitized[key] = headers[key];
      }
    }
  }

  return sanitized;
}
