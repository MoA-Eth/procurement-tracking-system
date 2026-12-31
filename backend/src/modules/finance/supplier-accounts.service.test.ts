import { describe, expect, it } from 'vitest';
import { toAccount } from './supplier-accounts.service.js';

function makeSupplier(
  contracts: Record<string, unknown>[],
  status = 'ACTIVE',
  closureStatus: 'REQUESTED' | 'CLOSED' | 'REJECTED' = 'REQUESTED',
) {
  return {
    id: 'supplier-1',
    name: 'Example Supplier',
    tinNumber: 'TIN-123',
    email: null,
    phone: null,
    status,
    contracts,
    accountClosures: [
      {
        id: 'closure-1',
        supplierId: 'supplier-1',
        reason: 'Supplier account review',
        status: closureStatus,
        requestedById: 'finance-1',
        closedById: null,
        requestedAt: new Date('2026-03-01T00:00:00.000Z'),
        closedAt: null,
        createdAt: new Date('2026-03-01T00:00:00.000Z'),
        updatedAt: new Date('2026-03-01T00:00:00.000Z'),
      },
    ],
  } as Parameters<typeof toAccount>[0];
}

function makeContract(overrides: Record<string, unknown> = {}) {
  return {
    id: 'contract-1',
    contractNo: 'CON-001',
    purchaseOrderNo: null,
    status: 'ACTIVE',
    currency: 'ETB',
    totalValue: 100,
    contractAmountWithVat: null,
    awardDate: new Date('2026-01-01T00:00:00.000Z'),
    signatureDate: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    payments: [
      {
        amount: 40,
        paymentDate: new Date('2026-02-01T00:00:00.000Z'),
        referenceNo: 'PAY-001',
        paymentType: 'INTERIM_1',
      },
    ],
    ...overrides,
  };
}

describe('supplier account calculations', () => {
  it('keeps statement balances separate for each currency', () => {
    const account = toAccount(
      makeSupplier([
        makeContract(),
        makeContract({
          id: 'contract-2',
          contractNo: 'CON-002',
          currency: 'USD',
          totalValue: 80,
          payments: [],
        }),
      ]),
    );

    expect(account.balances).toEqual([
      { currency: 'ETB', totalObligations: 100, paidAmount: 40, outstandingBalance: 60 },
      { currency: 'USD', totalObligations: 80, paidAmount: 0, outstandingBalance: 80 },
    ]);
    expect(account.movements.map(({ currency, type, balance }) => [currency, type, balance])).toEqual([
      ['ETB', 'OBLIGATION', 100],
      ['USD', 'OBLIGATION', 80],
      ['ETB', 'PAYMENT', 60],
    ]);
  });

  it('allows final closure only when a closure is pending and all balances are settled', () => {
    const settled = toAccount(
      makeSupplier([
        makeContract({
          payments: [
            {
              amount: 100,
              paymentDate: new Date('2026-02-01T00:00:00.000Z'),
              referenceNo: 'PAY-001',
              paymentType: 'FINAL',
            },
          ],
        }),
      ]),
    );
    const closed = toAccount(makeSupplier([], 'CLOSED', 'REQUESTED'));
    const noRequest = toAccount(makeSupplier([], 'ACTIVE', 'REJECTED'));

    expect(settled.canClose).toBe(true);
    expect(closed.canClose).toBe(false);
    expect(noRequest.canClose).toBe(false);
  });
});