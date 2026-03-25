/**
 * Tickets Routes
 * 
 * File: src/routes/tickets.ts
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ZohoDeskClient } from '../services/zohoDeskClient.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
const deskClient = new ZohoDeskClient();

// Search tickets
router.get(
  '/',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const searchSchema = z.object({
        search: z.string().optional(),
        status: z.string().optional(),
        priority: z.string().optional(),
        assignee: z.string().optional(),
        department: z.string().optional(),
        limit: z.coerce.number().optional().default(10),
        offset: z.coerce.number().optional().default(0),
      });

      const params = searchSchema.parse(req.query);

      const tickets = await deskClient.searchTickets(
        params.search || '',
        params.status,
        params.limit
      );

      res.json({
        success: true,
        data: tickets,
        count: tickets.length,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get ticket details
router.get(
  '/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      if (!id) {
        throw new AppError(400, 'MISSING_PARAM', 'Ticket ID is required');
      }

      const ticket = await deskClient.getTicketDetails(id);

      res.json({
        success: true,
        data: ticket,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get ticket threads
router.get(
  '/:id/threads',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      if (!id) {
        throw new AppError(400, 'MISSING_PARAM', 'Ticket ID is required');
      }

      const threads = await deskClient.getTicketThread(id);

      res.json({
        success: true,
        data: threads,
        count: threads.length,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
