import type { Prisma } from '../../generated/prisma/index.js';
import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/errors.js';

const accountInclude = {
  contracts: {
    where: {
      deletedAt: null,
      status: { notIn: ['DRAFT', 'CANCELLED'] },
    },
    include: {
      payments: {
        where: { deletedAt: null, status: 'PAID' },
        orderBy: { paymentDate: 'asc' },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
  accountClosures: {
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.SupplierInclude;

type SupplierAccountRecord = Prisma.SupplierGetPayload<{
  include: typeof accountInclude;
}>;

function amount(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round((parsed + Number.EPSILON) * 100) / 100 : 0;
}

export function toAccount(supplier: SupplierAccountRecord) {
  const balances = new Map<string, { totalObligations: number; paidAmount: number }>();
  const obligations: {
    contractId: string;
    contractNo: string;
    purchaseOrderNo: string | null;
    status: string;
    currency: string;
    totalAmount: number;
    paidAmount: number;
    outstandingAmount: number;
  }[] = [];
  const rawMovements: {
    date: Date;
    type: 'OBLIGATION' | 'PAYMENT';
    reference: string;
    description: string;
    currency: string;
    debit: number;
    credit: number;
  }[] = [];

  for (const contract of supplier.contracts) {
    const currency = contract.currency || 'ETB';
    const totalAmount = amount(contract.contractAmountWithVat ?? contract.totalValue);
    const paidAmount = amount(
      contract.payments.reduce((total, payment) => total + Number(payment.amount), 0),
    );
    const outstandingAmount = Math.max(0, amount(totalAmount - paidAmount));
    const current = balances.get(currency) ?? { totalObligations: 0, paidAmount: 0 };
    current.totalObligations = amount(current.totalObligations + totalAmount);
    current.paidAmount = amount(current.paidAmount + paidAmount);
    balances.set(currency, current);

    if (outstandingAmount > 0) {
      obligations.push({
        contractId: contract.id,
        contractNo: contract.contractNo,
        purchaseOrderNo: contract.purchaseOrderNo,
        status: contract.status,
        currency,
        totalAmount,
        paidAmount,
        outstandingAmount,
      });
    }

    rawMovements.push({
      date: contract.awardDate ?? contract.signatureDate ?? contract.createdAt,
      type: 'OBLIGATION',
      reference: contract.contractNo,
      description: `Contract obligation${contract.purchaseOrderNo ? ` · PO ${contract.purchaseOrderNo}` : ''}`,
      currency,
      debit: totalAmount,
      credit: 0,
    });

    for (const payment of contract.payments) {
      rawMovements.push({
        date: payment.paymentDate,
        type: 'PAYMENT',
        reference: payment.referenceNo,
        description: payment.paymentType || 'Supplier payment',
        currency,
        debit: 0,
        credit: amount(payment.amount),
      });
    }
  }

  rawMovements.sort(
    (left, right) =>
      left.date.getTime() - right.date.getTime() ||
      (left.type === right.type ? 0 : left.type === 'OBLIGATION' ? -1 : 1),
  );
  const runningBalances = new Map<string, number>();
  const movements = rawMovements.map((movement) => {
    const balance = amount(
      (runningBalances.get(movement.currency) ?? 0) + movement.debit - movement.credit,
    );
    runningBalances.set(movement.currency, balance);
    return { ...movement, balance };
  });

  const balanceSummary = [...balances.entries()]
    .map(([currency, value]) => ({
      currency,
      totalObligations: value.totalObligations,
      paidAmount: value.paidAmount,
      outstandingBalance: Math.max(
        0,
        amount(value.totalObligations - value.paidAmount),
      ),
    }))
    .sort((left, right) => left.currency.localeCompare(right.currency));

  return {
    supplier: {
      id: supplier.id,
      name: supplier.name,
      tinNumber: supplier.tinNumber,
      email: supplier.email,
      phone: supplier.phone,
      status: supplier.status,
    },
    balances: balanceSummary,
    obligations: obligations.sort((left, right) => right.outstandingAmount - left.outstandingAmount),
    movements,
    closureRequest: supplier.accountClosures[0] ?? null,
    canClose:
      supplier.status !== 'CLOSED' &&
      supplier.accountClosures[0]?.status === 'REQUESTED' &&
      balanceSummary.every((balance) => balance.outstandingBalance <= 0),
  };
}

async function findAccount(
  client: Pick<Prisma.TransactionClient, 'supplier'>,
  supplierId: string,
) {
  return client.supplier.findFirst({
    where: { id: supplierId, deletedAt: null },
    include: accountInclude,
  });
}

export async function getSupplierAccounts(search?: string) {
  const query = search?.trim();
  const suppliers = await prisma.supplier.findMany({
    where: {
      deletedAt: null,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' } },
              { tinNumber: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: accountInclude,
    orderBy: { name: 'asc' },
    take: 100,
  });

  return suppliers.map((supplier) => {
    const account = toAccount(supplier);
    return {
      supplier: account.supplier,
      balances: account.balances,
      obligationsCount: account.obligations.length,
      closureRequest: account.closureRequest,
    };
  });
}

export async function getSupplierAccount(supplierId: string) {
  const supplier = await findAccount(prisma, supplierId);
  if (!supplier) throw ApiError.notFound('Supplier account not found');
  return toAccount(supplier);
}

export async function requestSupplierAccountClosure(
  supplierId: string,
  requestedById: string,
  reason: string,
) {
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, deletedAt: null },
    select: { id: true, status: true },
  });
  if (!supplier) throw ApiError.notFound('Supplier account not found');
  if (supplier.status === 'CLOSED') {
    throw ApiError.conflict('This supplier account is already closed');
  }

  const pendingRequest = await prisma.supplierAccountClosure.findFirst({
    where: { supplierId, status: 'REQUESTED' },
    select: { id: true },
  });
  if (pendingRequest) {
    throw ApiError.conflict('A closure request is already pending for this account');
  }

  return prisma.supplierAccountClosure.create({
    data: { supplierId, requestedById, reason },
  });
}

export async function closeSupplierAccount(supplierId: string, closedById: string) {
  return prisma.$transaction(async (transaction) => {
    const supplier = await findAccount(transaction, supplierId);
    if (!supplier) throw ApiError.notFound('Supplier account not found');
    if (supplier.status === 'CLOSED') {
      throw ApiError.conflict('This supplier account is already closed');
    }

    const request = supplier.accountClosures[0];
    if (!request || request.status !== 'REQUESTED') {
      throw ApiError.conflict('Submit a closure request before closing this account');
    }

    const account = toAccount(supplier);
    const outstanding = account.balances.filter(
      (balance) => balance.outstandingBalance > 0,
    );
    if (outstanding.length > 0) {
      throw ApiError.conflict('Settle all outstanding supplier obligations before closing this account');
    }

    await transaction.supplier.update({
      where: { id: supplierId },
      data: { status: 'CLOSED' },
    });
    return transaction.supplierAccountClosure.update({
      where: { id: request.id },
      data: { status: 'CLOSED', closedById, closedAt: new Date() },
    });
  });
}