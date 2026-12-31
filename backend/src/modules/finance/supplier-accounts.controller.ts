import type { Request, Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../../utils/errors.js';
import * as supplierAccountsService from './supplier-accounts.service.js';

const closureRequestSchema = z.object({
  reason: z.string().trim().min(5).max(2000),
});

export const supplierAccountsController = {
  async list(req: Request, res: Response) {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = await supplierAccountsService.getSupplierAccounts(search);
    res.json({ data });
  },

  async get(req: Request, res: Response) {
    const data = await supplierAccountsService.getSupplierAccount(
      String(req.params.supplierId),
    );
    res.json({ data });
  },

  async requestClosure(req: Request, res: Response) {
    const parsed = closureRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest('A closure reason of 5 to 2000 characters is required');
    }
    if (!req.user?.id) throw ApiError.unauthorized();
    const data = await supplierAccountsService.requestSupplierAccountClosure(
      String(req.params.supplierId),
      req.user.id,
      parsed.data.reason,
    );
    res.status(201).json({ data, message: 'Supplier account closure requested' });
  },

  async close(req: Request, res: Response) {
    if (!req.user?.id) throw ApiError.unauthorized();
    const data = await supplierAccountsService.closeSupplierAccount(
      String(req.params.supplierId),
      req.user.id,
    );
    res.json({ data, message: 'Supplier account closed successfully' });
  },
};