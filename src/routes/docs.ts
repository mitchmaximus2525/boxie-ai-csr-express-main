/**
 * Internal Docs Routes
 * 
 * File: src/routes/docs.ts
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { InternalDocs } from '../services/internalDocs.js';

const router = Router();
const internalDocs = new InternalDocs();

// Search internal documentation
router.get(
  '/',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const searchSchema = z.object({
        search: z.string().optional(),
        category: z.string().optional(),
        limit: z.coerce.number().optional().default(10),
        offset: z.coerce.number().optional().default(0),
      });

      const params = searchSchema.parse(req.query);

      // Search internal docs
      const results = await internalDocs.search({
        query: params.search || '',
        category: params.category,
        limit: params.limit,
        offset: params.offset,
      });

      res.json({
        success: true,
        data: results,
        count: results.length,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
