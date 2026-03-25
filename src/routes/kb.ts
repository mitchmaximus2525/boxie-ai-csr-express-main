/**
 * Knowledge Base Routes
 * 
 * File: src/routes/kb.ts
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ZohoKBClient } from '../services/zohoKBClient.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
const kbClient = new ZohoKBClient();

// Search KB articles
router.get(
  '/articles',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const searchSchema = z.object({
        search: z.string().optional(),
        category: z.string().optional(),
        status: z.string().optional(),
        limit: z.coerce.number().optional().default(10),
        offset: z.coerce.number().optional().default(0),
      });

      const params = searchSchema.parse(req.query);

      // Call actual Zoho KB API
      const articles = await kbClient.searchArticles({
        query: params.search,
        category: params.category,
        status: params.status,
        limit: params.limit,
        offset: params.offset,
      });

      res.json({
        success: true,
        data: articles,
        count: articles.length,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get specific KB article
router.get(
  '/articles/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      if (!id) {
        throw new AppError(400, 'MISSING_PARAM', 'Article ID is required');
      }

      // Call actual Zoho KB API
      const article = await kbClient.getArticle(id);

      res.json({
        success: true,
        data: article,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
