/**
 * Contacts Routes
 * 
 * File: src/routes/contacts.ts
 */

import { Router, Request, Response, NextFunction } from 'express';
import { ZohoDeskClient } from '../services/zohoDeskClient.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
const deskClient = new ZohoDeskClient();

// Get contact details
router.get(
  '/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      if (!id) {
        throw new AppError(400, 'MISSING_PARAM', 'Contact ID is required');
      }

      // Call actual Zoho Desk Contacts API
      const contact = await deskClient.getContact(id);

      res.json({
        success: true,
        data: contact,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
