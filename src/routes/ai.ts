/**
 * AI/RAG Endpoints for Tickets
 * 
 * Real AI features powered by Claude (Anthropic):
 * - Generate response drafts
 * - Summarize tickets
 * - Suggest resolution
 * 
 * File: src/routes/ai.ts
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ZohoDeskClient } from '../services/zohoDeskClient.js';
import { ZohoKBClient } from '../services/zohoKBClient.js';
import { aiService } from '../services/aiService.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
const deskClient = new ZohoDeskClient();
const kbClient = new ZohoKBClient();

// Schema for response generation request
const generateResponseSchema = z.object({
  tone: z.enum(['professional', 'friendly', 'urgent']).optional().default('professional'),
  includeReferences: z.boolean().optional().default(true),
});

// Schema for summarization request
const summarizeSchema = z.object({
  includeNextSteps: z.boolean().optional().default(true),
  maxLength: z.number().optional().default(500),
});

/**
 * POST /api/ai/tickets/:id/generate-response
 * Generate an AI-powered response draft for a ticket
 */
router.post(
  '/tickets/:id/generate-response',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = req.params.id;
      const body = generateResponseSchema.parse(req.body);

      if (!ticketId) {
        throw new AppError(400, 'MISSING_PARAM', 'Ticket ID is required');
      }

      if (!aiService.isAvailable) {
        throw new AppError(503, 'AI_UNAVAILABLE', 'AI service is not configured. Set ANTHROPIC_API_KEY.');
      }

      // Fetch ticket details + threads in parallel
      const [ticket, threads] = await Promise.all([
        deskClient.getTicketDetails(ticketId),
        deskClient.getTicketThread(ticketId),
      ]);

      if (!ticket) {
        throw new AppError(404, 'NOT_FOUND', `Ticket ${ticketId} not found`);
      }

      // Optionally fetch KB articles for RAG context
      let kbArticles: any[] = [];
      if (body.includeReferences && ticket.subject) {
        try {
          kbArticles = await kbClient.searchArticles(ticket.subject, 3);
        } catch {
          // KB search failure shouldn't block response generation
        }
      }

      const result = await aiService.generateResponse({
        ticket,
        threads,
        kbArticles,
        tone: body.tone,
        includeReferences: body.includeReferences,
      });

      res.json({
        success: true,
        data: result,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/ai/tickets/:id/summarize
 * Generate a summary of the ticket with next steps
 */
router.post(
  '/tickets/:id/summarize',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = req.params.id;
      const body = summarizeSchema.parse(req.body);

      if (!ticketId) {
        throw new AppError(400, 'MISSING_PARAM', 'Ticket ID is required');
      }

      if (!aiService.isAvailable) {
        throw new AppError(503, 'AI_UNAVAILABLE', 'AI service is not configured. Set ANTHROPIC_API_KEY.');
      }

      // Fetch ticket details + threads in parallel
      const [ticket, threads] = await Promise.all([
        deskClient.getTicketDetails(ticketId),
        deskClient.getTicketThread(ticketId),
      ]);

      if (!ticket) {
        throw new AppError(404, 'NOT_FOUND', `Ticket ${ticketId} not found`);
      }

      const result = await aiService.summarize({
        ticket,
        threads,
        includeNextSteps: body.includeNextSteps,
        maxLength: body.maxLength,
      });

      res.json({
        success: true,
        data: result,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/ai/tickets/:id/suggest-resolution
 * Analyse ticket and suggest a resolution approach
 */
router.get(
  '/tickets/:id/similar-resolved',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = req.params.id;

      if (!ticketId) {
        throw new AppError(400, 'MISSING_PARAM', 'Ticket ID is required');
      }

      if (!aiService.isAvailable) {
        throw new AppError(503, 'AI_UNAVAILABLE', 'AI service is not configured. Set ANTHROPIC_API_KEY.');
      }

      // Fetch ticket details + threads in parallel
      const [ticket, threads] = await Promise.all([
        deskClient.getTicketDetails(ticketId),
        deskClient.getTicketThread(ticketId),
      ]);

      if (!ticket) {
        throw new AppError(404, 'NOT_FOUND', `Ticket ${ticketId} not found`);
      }

      const result = await aiService.suggestResolution({ ticket, threads });

      res.json({
        success: true,
        data: result,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
