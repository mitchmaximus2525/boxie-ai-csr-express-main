import { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';

export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

/**
 * Middleware to validate API key from query param or header
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const { authMode, authQueryParam, authHeaderName, boxieApiKey } = config;

  let providedKey: string | undefined;

  if (authMode === 'query') {
    providedKey = req.query[authQueryParam] as string;
  } else {
    providedKey = req.get(authHeaderName);
  }

  if (!providedKey) {
    res.status(401).json({
      success: false,
      error: {
        code: 'MISSING_API_KEY',
        message: authMode === 'query' 
          ? `API key must be provided in query parameter: ${authQueryParam}`
          : `API key must be provided in header: ${authHeaderName}`,
      },
    });
    return;
  }

  if (providedKey !== boxieApiKey) {
    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_API_KEY',
        message: 'Invalid API key provided',
      },
    });
    return;
  }

  next();
}
