import { Router } from 'express';
import { authenticate, authorizeOnly } from '../../middleware/auth.js';
import { financeController } from './finance.controller.js';

const router = Router();
router.use(authenticate);

// Disbursements and SMS alerts belong to the finance team: administrators are not let through
// (authorizeOnly), SUPERUSER still is. Directors and management only read disbursements, for their dashboards.

// Disbursements & Contracts Lookup
router.get(
  '/contracts-lookup',
  authorizeOnly('FINANCE'),
  (req, res, next) => financeController.getContractsLookup(req, res).catch(next),
);
router.post(
  '/disbursements',
  authorizeOnly('FINANCE'),
  (req, res, next) => financeController.createDisbursement(req, res).catch(next),
);
router.get(
  '/disbursements',
  authorizeOnly('FINANCE', 'MANAGEMENT', 'DIRECTOR'),
  (req, res, next) => financeController.getDisbursements(req, res).catch(next),
);
router.get(
  '/disbursements/:id',
  authorizeOnly('FINANCE', 'MANAGEMENT', 'DIRECTOR'),
  (req, res, next) => financeController.getDisbursementById(req, res).catch(next),
);
router.post(
  '/disbursements/:id/retry-sms',
  authorizeOnly('FINANCE'),
  (req, res, next) => financeController.retrySms(req, res).catch(next),
);

// SMS settings
router.get(
  '/settings',
  authorizeOnly('FINANCE'),
  (req, res, next) => financeController.getSmsSettings(req, res).catch(next),
);
router.put(
  '/settings',
  authorizeOnly('FINANCE'),
  (req, res, next) => financeController.updateSmsSettings(req, res).catch(next),
);
router.post(
  '/settings/test-sms',
  authorizeOnly('FINANCE'),
  (req, res, next) => financeController.testSms(req, res).catch(next),
);

export default router;
