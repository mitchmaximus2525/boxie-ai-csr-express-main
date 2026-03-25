import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

/**
 * Rate limiting middleware for API endpoints
 */
export const rateLimitMiddleware = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Too many requests. Limit is ${config.rateLimitMaxRequests} requests per ${config.rateLimitWindowMs / 1000} seconds.`,
      },
      requestId: req.requestId || 'unknown',
    });
  },
  skip: () => false,
});
