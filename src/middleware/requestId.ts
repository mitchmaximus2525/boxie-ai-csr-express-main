import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';

// Extend Express Request type to include requestId
declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
  }
}

/**
 * Middleware to add request ID to each request
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = req.get('X-Request-Id') || randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
