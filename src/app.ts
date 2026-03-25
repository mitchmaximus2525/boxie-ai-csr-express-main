/**
 * Refactored Express App (No MCP)
 * Pure REST API for Boxie AI CSR
 * 
 * Usage:
 * 1. Copy this as src/app.ts
 * 2. Delete src/mcp/ folder
 * 3. Create src/routes/ with individual route files (see examples below)
 * 4. Remove @modelcontextprotocol/sdk from package.json
 */

import path from 'path';
import { fileURLToPath } from 'url';
import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
// @ts-expect-error swagger-ui-express does not include type definitions
import swaggerUi from 'swagger-ui-express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import { config } from './config.js';
import { buildOpenApiSpec } from './openapi.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { authMiddleware } from './middleware/auth.js';
import { rateLimitMiddleware } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { getAllCircuitBreakerStats } from './utils/circuitBreaker.js';
import { rootLogger as logger } from './utils/logger.js';

// Import route handlers
import ticketsRouter from './routes/tickets.js';
import contactsRouter from './routes/contacts.js';
import kbRouter from './routes/kb.js';
import docsRouter from './routes/docs.js';
import aiRouter from './routes/ai.js';

export function createApp() {
  const app = express();
  const openApiSpec = buildOpenApiSpec();

  // Security middleware — relax for widget embedding in Zoho Desk
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));

  // CORS — allow Zoho Desk to embed the widget
  app.use(cors({
    origin: [/\.zoho\.com$/, /\.zohodesk\.com$/, /localhost/],
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-API-Key', 'Authorization'],
    credentials: true,
  }));

  // Body parsing
  app.use(express.json());

  // Request ID middleware
  app.use(requestIdMiddleware);

  // Request logging
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.on('finish', () => {
      const payload = {
        method: req.method,
        url: req.originalUrl,
        statusCode: res.statusCode,
        requestId: req.requestId ?? 'unknown',
      };

      if (res.statusCode >= 500) {
        logger.error(payload, 'HTTP request completed with server error');
        return;
      }

      if (res.statusCode >= 400) {
        logger.warn(payload, 'HTTP request completed with client error');
        return;
      }

      logger.info(payload, 'HTTP request completed');
    });

    next();
  });

  // Serve extension widget UI (no auth required)
  app.use('/widget', express.static(path.join(__dirname, '..', 'public')));

  // Health check endpoint (no auth required)
  app.get('/health', (req: Request, res: Response) => {
    const circuitBreakerStats = getAllCircuitBreakerStats();
    const allHealthy = Object.values(circuitBreakerStats).every((cb) => cb.state === 'CLOSED');

    res.status(allHealthy ? 200 : 503).json({
      status: allHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      circuitBreakers: circuitBreakerStats,
    });
  });

  // OpenAPI endpoints (no auth required)
  app.get('/openapi.json', (req: Request, res: Response) => {
    res.json(openApiSpec);
  });

  app.use(
    '/swagger',
    ...(swaggerUi.serve as any[]),
    swaggerUi.setup(openApiSpec, {
      explorer: true,
      customSiteTitle: 'Boxie AI CSR API Docs',
    })
  );

  // API documentation endpoint
  app.get('/api', (req: Request, res: Response) => {
    res.json({
      name: 'Boxie AI CSR - Express API',
      version: '1.0.0',
      openApi: {
        spec: '/openapi.json',
        ui: '/swagger',
      },
      features: ['Ticket Management', 'Knowledge Base Search', 'AI/RAG Features'],
      endpoints: {
        tickets: {
          search: 'GET /api/tickets?search=...&status=...&priority=...',
          get: 'GET /api/tickets/:id',
          threads: 'GET /api/tickets/:id/threads',
        },
        ticketsAI: {
          generateResponse: 'POST /api/ai/tickets/:id/generate-response',
          summarize: 'POST /api/ai/tickets/:id/summarize',
          suggestResolution: 'GET /api/ai/tickets/:id/similar-resolved',
        },
        contacts: {
          get: 'GET /api/contacts/:id',
        },
        kb: {
          search: 'GET /api/kb/articles?search=...',
          get: 'GET /api/kb/articles/:id',
        },
        docs: {
          search: 'GET /api/docs?search=...',
        },
      },
      authentication: `Use API key via ${config.authMode === 'query' ? `query param: ?${config.authQueryParam}=key` : `header: ${config.authHeaderName}`}`,
      capabilities: {
        aiPowered: 'Claude (Anthropic) RAG integration',
        ticketAnalysis: 'Sentiment, category prediction, priority suggestion',
        responseGeneration: 'AI-drafted responses with context awareness',
        resolutionSuggestion: 'AI-powered resolution recommendations',
      },
    });
  });

  // Protected API routes
  app.use('/api/tickets', authMiddleware, rateLimitMiddleware, ticketsRouter);
  app.use('/api/ai', authMiddleware, rateLimitMiddleware, aiRouter);
  app.use('/api/contacts', authMiddleware, rateLimitMiddleware, contactsRouter);
  app.use('/api/kb', authMiddleware, rateLimitMiddleware, kbRouter);
  app.use('/api/docs', authMiddleware, rateLimitMiddleware, docsRouter);

  // 404 handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route not found: ${req.method} ${req.path}`,
      },
      requestId: req.requestId || 'unknown',
    });
  });

  // Error handler (must be last)
  app.use(errorHandler);

  return app;
}

export { logger };
