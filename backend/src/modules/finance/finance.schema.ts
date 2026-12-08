import { z } from 'zod';

export const DisbursementSchema = z.object({
  referenceNo: z.string().min(1, 'Voucher reference is required').max(100),
  payeeName: z.string().min(1, 'Payee/Beneficiary name is required').max(255),
  amount: z.number().positive('Amount must be positive'),
  category: z.enum([
    'PROCUREMENT_GOODS',
    'CONTRACTOR_WORKS',
    'PROJECT_GRANT',
    'OPERATIONAL_ADMIN',
    'OTHER_GENERAL',
  ]),
  paymentMethod: z.enum(['BANK_TRANSFER', 'CHEQUE_CPO', 'CASH']),
  paymentDate: z.string().min(1, 'Payment date is required'),
  remarks: z.string().max(1000).optional(),
  contractId: z.string().optional().nullable(),
  paymentType: z
    .enum([
      'ADVANCE',
      'INTERIM_1',
      'INTERIM_2',
      'FINAL',
      'RETENTION_WITHHOLDING',
      'RETENTION_PAYMENT',
      'OTHER',
    ])
    .optional()
    .nullable(),
});

export type DisbursementInput = z.infer<typeof DisbursementSchema>;

export const SMS_GATEWAY_TYPES = ['HTTP', 'SMPP'] as const;
export type SmsGatewayType = (typeof SMS_GATEWAY_TYPES)[number];

export const SMS_GATEWAY_AUTH_FORMATS = ['BEARER', 'RAW'] as const;
export type SmsGatewayAuthFormat = (typeof SMS_GATEWAY_AUTH_FORMATS)[number];

export const SmsSettingsSchema = z.object({
  smsEnabled: z.boolean(),
  gatewayType: z.enum(SMS_GATEWAY_TYPES).optional(),
  gatewayUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || z.string().url().safeParse(val).success,
      { message: 'Must be a valid URL' },
    ),
  gatewayApiKey: z.string().max(500).optional(),
  gatewayAuthFormat: z.enum(SMS_GATEWAY_AUTH_FORMATS).optional(),
  smppHost: z.string().trim().max(255).optional(),
  smppPort: z.coerce.number().int().min(1).max(65535).optional(),
  smppSystemId: z.string().trim().max(64).optional(),
  smppPassword: z.string().max(128).optional(),
  smppSourceAddr: z.string().trim().max(32).optional(),
  thresholdEtb: z.number().positive().int(),
  recipients: z.array(z.object({
    name: z.string().trim().min(1),
    phone: z.string().trim().min(7).max(20),
  })),
  mockMode: z.boolean().optional(),
});

export type SmsSettingsInput = z.infer<typeof SmsSettingsSchema>;
