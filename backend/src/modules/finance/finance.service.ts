import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { ApiError } from '../../utils/errors.js';
import type {
  DisbursementInput,
  SmsGatewayAuthFormat,
  SmsGatewayType,
  SmsSettingsInput,
} from './finance.schema.js';
import { sendSmsBatchViaSmpp, sendSmsViaSmpp } from './smpp.client.js';

const SMS_THRESHOLD_DEFAULT = 20_000_000;
const SMPP_PORT_DEFAULT = 5019;
export const MASKED_GATEWAY_API_KEY = '***';

// ─── Settings helpers ──────────────────────────────────────────────────────────

async function getSetting(key: string, defaultVal = ''): Promise<string> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return row?.value ?? defaultVal;
}

async function setSetting(key: string, value: string): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export async function getSmsSettings() {
  const [
    enabled,
    gatewayTypeRaw,
    gatewayUrl,
    gatewayApiKey,
    authFormat,
    smppHost,
    smppPortRaw,
    smppSystemId,
    smppPassword,
    smppSourceAddr,
    threshold,
    recipientsJson,
    mockMode,
  ] = await Promise.all([
    getSetting('sms_enabled', 'false'),
    getSetting('sms_gateway_type', 'HTTP'),
    getSetting('sms_gateway_url', ''),
    getSetting('sms_gateway_api_key', ''),
    getSetting('sms_gateway_auth_format', 'BEARER'),
    getSetting('sms_smpp_host', ''),
    getSetting('sms_smpp_port', String(SMPP_PORT_DEFAULT)),
    getSetting('sms_smpp_system_id', ''),
    getSetting('sms_smpp_password', ''),
    getSetting('sms_smpp_source_addr', ''),
    getSetting('sms_threshold_etb', String(SMS_THRESHOLD_DEFAULT)),
    getSetting('sms_recipients', '[]'),
    getSetting('sms_mock_mode', 'true'),
  ]);

  let recipients: { name: string; phone: string }[] = [];
  try {
    recipients = JSON.parse(recipientsJson);
  } catch {
    recipients = [];
  }

  const gatewayType: SmsGatewayType = gatewayTypeRaw === 'SMPP' ? 'SMPP' : 'HTTP';
  const gatewayAuthFormat: SmsGatewayAuthFormat = authFormat === 'RAW' ? 'RAW' : 'BEARER';
  const parsedPort = parseInt(smppPortRaw, 10);

  return {
    smsEnabled: enabled === 'true',
    gatewayType,
    gatewayUrl,
    gatewayApiKey,
    gatewayAuthFormat,
    smppHost,
    smppPort: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : SMPP_PORT_DEFAULT,
    smppSystemId,
    smppPassword,
    smppSourceAddr,
    thresholdEtb: parseInt(threshold, 10) || SMS_THRESHOLD_DEFAULT,
    recipients,
    mockMode: mockMode === 'true',
  };
}

const GATEWAY_MANAGER_ROLES = new Set(['FINANCE', 'FinanceOfficer', 'SUPERUSER']);

/** The finance team (and SUPERUSER) may change where the gateway connects and the credentials it uses. */
export function canManageSmsGateway(
  user: { role?: unknown; authRole?: unknown } | undefined,
): boolean {
  if (!user) return false;
  return GATEWAY_MANAGER_ROLES.has(String(user.role)) || GATEWAY_MANAGER_ROLES.has(String(user.authRole));
}

function isSecretChange(submitted: string | undefined, current: string): boolean {
  if (submitted === undefined || submitted === MASKED_GATEWAY_API_KEY) return false;
  return submitted.trim() !== current.trim();
}

/**
 * Returns the names of gateway connection fields that `data` would change.
 * Fields left undefined, and secrets submitted as the masked placeholder, count as unchanged.
 */
function getChangedGatewayFields(
  data: SmsSettingsInput,
  current: Awaited<ReturnType<typeof getSmsSettings>>,
): string[] {
  const changed: string[] = [];
  if (data.gatewayType !== undefined && data.gatewayType !== current.gatewayType) changed.push('gatewayType');
  if (data.gatewayUrl.trim() !== current.gatewayUrl.trim()) changed.push('gatewayUrl');
  if (data.gatewayAuthFormat !== undefined && data.gatewayAuthFormat !== current.gatewayAuthFormat) {
    changed.push('gatewayAuthFormat');
  }
  if (isSecretChange(data.gatewayApiKey, current.gatewayApiKey)) changed.push('gatewayApiKey');
  if (data.smppHost !== undefined && data.smppHost.trim() !== current.smppHost.trim()) changed.push('smppHost');
  if (data.smppPort !== undefined && data.smppPort !== current.smppPort) changed.push('smppPort');
  if (data.smppSystemId !== undefined && data.smppSystemId.trim() !== current.smppSystemId.trim()) {
    changed.push('smppSystemId');
  }
  if (data.smppPassword !== undefined && data.smppPassword !== MASKED_GATEWAY_API_KEY && data.smppPassword !== current.smppPassword) {
    changed.push('smppPassword');
  }
  if (data.smppSourceAddr !== undefined && data.smppSourceAddr.trim() !== current.smppSourceAddr.trim()) {
    changed.push('smppSourceAddr');
  }
  return changed;
}

export interface UpdateSmsSettingsOptions {
  /** Whether the caller may change gateway connection settings and credentials. */
  canManageGateway: boolean;
}

export async function updateSmsSettings(
  data: SmsSettingsInput,
  options: UpdateSmsSettingsOptions = { canManageGateway: true },
): Promise<void> {
  const current = await getSmsSettings();
  const changedGatewayFields = getChangedGatewayFields(data, current);

  if (!options.canManageGateway && changedGatewayFields.length > 0) {
    throw ApiError.forbidden(
      `Only administrators can change SMS gateway connection settings (${changedGatewayFields.join(', ')})`,
    );
  }

  // A saved secret must never be reused against a different endpoint: otherwise it could be
  // sent to a server chosen by whoever edits the address. Require it to be re-entered.
  const keepsSavedApiKey =
    current.gatewayApiKey !== '' &&
    (data.gatewayApiKey === undefined || data.gatewayApiKey === MASKED_GATEWAY_API_KEY);
  if (keepsSavedApiKey && changedGatewayFields.includes('gatewayUrl')) {
    throw ApiError.badRequest('Re-enter the gateway API key when changing the gateway URL');
  }
  const keepsSavedSmppPassword =
    current.smppPassword !== '' &&
    (data.smppPassword === undefined || data.smppPassword === MASKED_GATEWAY_API_KEY);
  if (
    keepsSavedSmppPassword &&
    ['smppHost', 'smppPort', 'smppSystemId'].some((f) => changedGatewayFields.includes(f))
  ) {
    throw ApiError.badRequest('Re-enter the SMPP password when changing the SMSC host, port, or System ID');
  }

  const updates: Promise<void>[] = [
    setSetting('sms_enabled', data.smsEnabled ? 'true' : 'false'),
    setSetting('sms_gateway_url', data.gatewayUrl.trim()),
    setSetting('sms_threshold_etb', String(data.thresholdEtb)),
    setSetting('sms_recipients', JSON.stringify(data.recipients)),
    setSetting('sms_mock_mode', (data.mockMode ?? false) ? 'true' : 'false'),
  ];

  if (data.gatewayType !== undefined) {
    updates.push(setSetting('sms_gateway_type', data.gatewayType));
  }

  if (data.gatewayAuthFormat !== undefined) {
    updates.push(setSetting('sms_gateway_auth_format', data.gatewayAuthFormat));
  }

  // Preserve saved key when masked placeholder ('***') or undefined is submitted
  if (
    data.gatewayApiKey !== undefined &&
    data.gatewayApiKey !== MASKED_GATEWAY_API_KEY
  ) {
    updates.push(setSetting('sms_gateway_api_key', data.gatewayApiKey.trim()));
  }

  if (data.smppHost !== undefined) {
    updates.push(setSetting('sms_smpp_host', data.smppHost.trim()));
  }
  if (data.smppPort !== undefined) {
    updates.push(setSetting('sms_smpp_port', String(data.smppPort)));
  }
  if (data.smppSystemId !== undefined) {
    updates.push(setSetting('sms_smpp_system_id', data.smppSystemId.trim()));
  }
  if (
    data.smppPassword !== undefined &&
    data.smppPassword !== MASKED_GATEWAY_API_KEY
  ) {
    updates.push(setSetting('sms_smpp_password', data.smppPassword));
  }
  if (data.smppSourceAddr !== undefined) {
    updates.push(setSetting('sms_smpp_source_addr', data.smppSourceAddr.trim()));
  }

  await Promise.all(updates);
}

// ─── SMS dispatch ──────────────────────────────────────────────────────────────

async function formatSmsMessage(
  amount: number,
  payeeName: string,
  referenceNo: string,
  category: string,
  contractNo?: string | null,
): Promise<string> {
  const amountFormatted = new Intl.NumberFormat('en-US').format(amount);
  const categoryLabels: Record<string, string> = {
    PROCUREMENT_GOODS: 'Procurement/Goods',
    CONTRACTOR_WORKS: 'Contractor/Works',
    PROJECT_GRANT: 'Project/Grant',
    OPERATIONAL_ADMIN: 'Operational/Admin',
    OTHER_GENERAL: 'General Ministry',
  };
  const catLabel = categoryLabels[category] || category;
  const contractPart = contractNo ? ` Contract: ${contractNo}.` : '';
  return `[MoA Alert] High-Value Disbursement: ETB ${amountFormatted} paid to ${payeeName} (${catLabel}).${contractPart} Ref: ${referenceNo}. Approve via Finance Portal.`;
}

export function buildGatewayHeaders(
  apiKey: string,
  authFormat: SmsGatewayAuthFormat = 'BEARER',
): Record<string, string> {
  const trimmedKey = apiKey.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (trimmedKey) {
    headers.Authorization = authFormat === 'RAW' ? trimmedKey : `Bearer ${trimmedKey}`;
  }
  return headers;
}

function formatFetchError(err: unknown): string {
  if (err instanceof Error) {
    const causeMsg =
      err.cause instanceof Error
        ? err.cause.message
        : typeof err.cause === 'string'
          ? err.cause
          : '';
    return causeMsg ? `${err.message} (${causeMsg})` : err.message;
  }
  return String(err);
}

export async function sendSmsToGateway(
  phone: string,
  message: string,
  gatewayUrl: string,
  apiKey: string,
  authFormat: SmsGatewayAuthFormat = 'BEARER',
): Promise<{ success: boolean; response: string }> {
  try {
    const res = await fetch(gatewayUrl, {
      method: 'POST',
      headers: buildGatewayHeaders(apiKey, authFormat),
      body: JSON.stringify({ to: phone, message }),
      signal: AbortSignal.timeout(10_000),
    });
    const text = (await res.text()).trim();
    if (!res.ok) {
      const reason = text || res.statusText || 'Gateway request failed';
      return { success: false, response: `HTTP ${res.status}: ${reason}` };
    }
    return {
      success: true,
      response: text || `HTTP ${res.status} OK`,
    };
  } catch (err: unknown) {
    return { success: false, response: formatFetchError(err) };
  }
}

export async function dispatchSms(paymentId: string): Promise<void> {
  try {
    const settings = await getSmsSettings();
    if (!settings.smsEnabled) {
      logger.info({ paymentId }, 'SMS disabled, skipping dispatch');
      return;
    }
    if (!settings.recipients.length) {
      logger.warn({ paymentId }, 'No SMS recipients configured');
      return;
    }

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { contract: true },
    });
    if (!payment) return;

    const message = await formatSmsMessage(
      Number(payment.amount),
      payment.payeeName || 'Unknown Payee',
      payment.referenceNo,
      payment.category || 'OTHER_GENERAL',
      payment.contract?.contractNo,
    );

    const statuses: string[] = [];

    if (!settings.mockMode && settings.gatewayType === 'SMPP') {
      const missingSmpp = !settings.smppHost || !settings.smppPort || !settings.smppSystemId;
      const smppResults = missingSmpp
        ? settings.recipients.map(() => ({
            success: false,
            response: 'SMPP host, port, and System ID must be configured',
          }))
        : await sendSmsBatchViaSmpp(
            settings.recipients.map((r) => ({ phone: r.phone, message })),
            {
              host: settings.smppHost,
              port: settings.smppPort,
              systemId: settings.smppSystemId,
              password: settings.smppPassword,
              sourceAddr: settings.smppSourceAddr || settings.smppSystemId,
            },
          );

      for (let idx = 0; idx < settings.recipients.length; idx++) {
        const recipient = settings.recipients[idx]!;
        const result = smppResults[idx] ?? { success: false, response: 'SMPP dispatch failed' };
        const status = result.success ? 'SENT' : 'FAILED';
        const gatewayResponse = result.response.substring(0, 500);
        const errorMessage = result.success ? null : result.response.substring(0, 500);

        await prisma.smsLog.create({
          data: {
            paymentId,
            recipientPhone: recipient.phone,
            recipientName: recipient.name,
            message,
            status,
            gatewayResponse,
            errorMessage,
            sentAt: new Date(),
          },
        });
        statuses.push(status);
      }
    } else {
      for (const recipient of settings.recipients) {
        let status = 'PENDING';
        let gatewayResponse: string | null = null;
        let errorMessage: string | null = null;

        if (settings.mockMode) {
          // Console/mock mode — log but don't call gateway
          logger.info(
            { paymentId, phone: recipient.phone, message },
            '[MOCK] SMS would be sent',
          );
          status = 'SENT';
          gatewayResponse = 'mock_mode';
        } else if (settings.gatewayUrl) {
          const result = await sendSmsToGateway(
            recipient.phone,
            message,
            settings.gatewayUrl,
            settings.gatewayApiKey,
            settings.gatewayAuthFormat,
          );
          status = result.success ? 'SENT' : 'FAILED';
          gatewayResponse = result.response.substring(0, 500);
          if (!result.success) errorMessage = result.response.substring(0, 500);
        } else {
          status = 'FAILED';
          errorMessage = 'Gateway URL not configured';
        }

        await prisma.smsLog.create({
          data: {
            paymentId,
            recipientPhone: recipient.phone,
            recipientName: recipient.name,
            message,
            status,
            gatewayResponse,
            errorMessage,
            sentAt: new Date(),
          },
        });

        statuses.push(status);
      }
    }

    const allSent = statuses.every((s) => s === 'SENT');
    const allFailed = statuses.every((s) => s === 'FAILED');
    const overallStatus = allSent ? 'SENT' : allFailed ? 'FAILED' : 'PARTIAL';

    await prisma.payment.update({
      where: { id: paymentId },
      data: { smsTriggered: true, smsStatus: overallStatus },
    });
  } catch (err) {
    logger.error({ paymentId, err }, 'SMS dispatch error');
    await prisma.payment.update({
      where: { id: paymentId },
      data: { smsStatus: 'FAILED' },
    }).catch(() => {});
  }
}

// ─── Disbursements ─────────────────────────────────────────────────────────────

export async function createDisbursement(data: DisbursementInput, userId: string) {
  const settings = await getSmsSettings();
  const threshold = settings.thresholdEtb;
  const willTriggerSms = settings.smsEnabled && data.amount >= threshold;

  const payment = await prisma.$transaction(async (tx) => {
    let resolvedPayee = data.payeeName;
    let resolvedContractId: string | null = null;

    if (data.contractId) {
      const contract = await tx.contract.findUnique({
        where: { id: data.contractId },
        include: { supplier: true },
      });

      if (contract) {
        resolvedContractId = contract.id;
        if (!resolvedPayee) {
          resolvedPayee = contract.supplier?.name || resolvedPayee;
        }

        const currentPaid = Number(contract.paidAmount || 0);
        const limit = Number(
          contract.contractAmountWithVat || contract.totalValue,
        );
        const newPaid = currentPaid + data.amount;
        const newRemaining = Math.max(0, limit - newPaid);

        await tx.contract.update({
          where: { id: contract.id },
          data: {
            paidAmount: newPaid,
            remainingValue: newRemaining,
          },
        });
      }
    }

    return await tx.payment.create({
      data: {
        referenceNo: data.referenceNo,
        payeeName: resolvedPayee,
        amount: data.amount,
        category: data.category,
        paymentMethod: data.paymentMethod,
        paymentType: data.paymentType ?? null,
        paymentDate: new Date(data.paymentDate),
        remarks: data.remarks ?? null,
        contractId: resolvedContractId,
        createdById: userId,
        status: 'PAID',
        smsTriggered: false,
        smsStatus: willTriggerSms ? 'PENDING' : null,
      },
    });
  });

  // Fire-and-forget SMS dispatch if threshold met
  if (willTriggerSms) {
    setImmediate(() => dispatchSms(payment.id));
  }

  return payment;
}

export async function getContractsLookup(search?: string) {
  const where: Record<string, unknown> = {
    deletedAt: null,
    status: {
      notIn: ['CANCELLED', 'TERMINATED'],
    },
  };

  if (search) {
    where.OR = [
      { contractNo: { contains: search, mode: 'insensitive' } },
      { purchaseOrderNo: { contains: search, mode: 'insensitive' } },
      { supplier: { name: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const contracts = await prisma.contract.findMany({
    where,
    select: {
      id: true,
      contractNo: true,
      purchaseOrderNo: true,
      totalValue: true,
      contractAmountWithVat: true,
      paidAmount: true,
      remainingValue: true,
      currency: true,
      sector: true,
      status: true,
      supplier: {
        select: {
          id: true,
          name: true,
          phone: true,
          tinNumber: true,
        },
      },
      _count: {
        select: { payments: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 40,
  });

  return contracts.map((c) => ({
    id: c.id,
    contractNo: c.contractNo,
    purchaseOrderNo: c.purchaseOrderNo,
    totalValue: Number(c.contractAmountWithVat || c.totalValue),
    paidAmount: Number(c.paidAmount),
    remainingValue: Number(c.remainingValue),
    currency: c.currency || 'ETB',
    sector: c.sector,
    status: c.status,
    supplierName: c.supplier?.name || '',
    supplierPhone: c.supplier?.phone || null,
    supplierTin: c.supplier?.tinNumber || null,
    paymentsCount: c._count?.payments ?? 0,
  }));
}

export async function getDisbursements(params: {
  page: number;
  limit: number;
  search?: string | undefined;
  category?: string | undefined;
  smsStatus?: string | undefined;
  minAmount?: number | undefined;
  maxAmount?: number | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}) {
  const { page, limit, search, category, smsStatus, minAmount, maxAmount, fromDate, toDate } = params;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {};

  if (search) {
    where.OR = [
      { referenceNo: { contains: search, mode: 'insensitive' } },
      { payeeName: { contains: search, mode: 'insensitive' } },
      { remarks: { contains: search, mode: 'insensitive' } },
    ];
  }
  if (category) where.category = category;
  if (smsStatus) where.smsStatus = smsStatus;
  if (minAmount !== undefined || maxAmount !== undefined) {
    where.amount = {
      ...(minAmount !== undefined ? { gte: minAmount } : {}),
      ...(maxAmount !== undefined ? { lte: maxAmount } : {}),
    };
  }
  if (fromDate || toDate) {
    where.paymentDate = {
      ...(fromDate ? { gte: new Date(fromDate) } : {}),
      ...(toDate ? { lte: new Date(toDate) } : {}),
    };
  }

  const [items, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        creator: { select: { id: true, displayName: true, email: true } },
        contract: {
          select: {
            id: true,
            contractNo: true,
            supplier: { select: { id: true, name: true } },
          },
        },
        smsLogs: { orderBy: { sentAt: 'desc' }, take: 10 },
      },
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getDisbursementById(id: string) {
  const payment = await prisma.payment.findUnique({
    where: { id },
    include: {
      creator: { select: { id: true, displayName: true, email: true } },
      contract: { select: { id: true, contractNo: true, supplier: true } },
      smsLogs: { orderBy: { sentAt: 'desc' } },
    },
  });
  if (!payment) throw ApiError.notFound('Disbursement not found');
  return payment;
}

export async function retrySms(paymentId: string) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw ApiError.notFound('Disbursement not found');

  // Reset status and dispatch
  await prisma.payment.update({
    where: { id: paymentId },
    data: { smsStatus: 'PENDING' },
  });
  await dispatchSms(paymentId);

  return { message: 'SMS retry initiated' };
}

export async function sendTestSms(phone: string) {
  const settings = await getSmsSettings();
  const testMessage = '[MoA Test] SMS gateway connectivity check from Procurement System.';
  if (settings.mockMode) {
    logger.info({ phone }, '[MOCK] Test SMS sent');
    return { success: true, message: 'Mock mode: SMS logged to console' };
  }
  if (settings.gatewayType === 'SMPP') {
    if (!settings.smppHost || !settings.smppPort || !settings.smppSystemId) {
      throw ApiError.badRequest('SMPP host, port, and System ID must be configured');
    }
    const result = await sendSmsViaSmpp(phone, testMessage, {
      host: settings.smppHost,
      port: settings.smppPort,
      systemId: settings.smppSystemId,
      password: settings.smppPassword,
      sourceAddr: settings.smppSourceAddr || settings.smppSystemId,
    });
    return { success: result.success, message: result.response };
  }
  if (!settings.gatewayUrl) {
    throw ApiError.badRequest('Gateway URL not configured');
  }
  const result = await sendSmsToGateway(
    phone,
    testMessage,
    settings.gatewayUrl,
    settings.gatewayApiKey,
    settings.gatewayAuthFormat,
  );
  return { success: result.success, message: result.response };
}
