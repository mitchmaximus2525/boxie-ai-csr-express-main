import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { sanitize } from '../utils/sanitize.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger({ module: 'error-handler' });

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/**
 * Centralized error handling middleware
 */
export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  const requestId = req.requestId || 'unknown';

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    logger.warn(
      {
        requestId,
        errors: err.errors,
        path: req.path,
      },
      'Validation error'
    );

    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request parameters',
        details: err.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
      },
      requestId,
    });
    return;
  }

  // Handle custom app errors
  if (err instanceof AppError) {
    logger.warn(
      {
        requestId,
        code: err.code,
        message: err.message,
        details: sanitize(err.details),
        path: req.path,
      },
      'Application error'
    );

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
      requestId,
    });
    return;
  }

  // Handle unknown errors
  logger.error(
    {
      requestId,
      error: err.message,
      stack: err.stack,
      path: req.path,
    },
    'Unexpected error'
  );

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
    requestId,
  });
}
