import { z } from "zod";
import { normalizeMoney } from "../utils/money";
import { isoDateSchema } from "./public";

/**
 * Money arrives as a string or number ("1250", "۱٬۲۵۰", 1250.5) and leaves validation as a canonical
 * decimal string with two digits ("1250.50"). Never a float.
 */
const money = z
  .union([z.string(), z.number()], "validation.money_invalid")
  .transform((v, ctx) => {
    const n = normalizeMoney(v);
    if (n === null) {
      ctx.addIssue({ code: "custom", message: "validation.money_invalid" });
      return z.NEVER;
    }
    return n;
  });
export const moneySchema = money.refine((v) => !v.startsWith("-"), "validation.money_invalid");
export const positiveMoneySchema = money.refine((v) => !v.startsWith("-") && v !== "0.00", "validation.amount_positive");

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : (v ?? null)), z.string().trim().max(max, "validation.too_long").nullable());

/** Free text that may be empty ("" when missing). */
const plainText = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.trim() : (v ?? "")), z.string().max(max, "validation.too_long"));

const reason = z.string().trim().min(3, "validation.reason_required").max(300, "validation.too_long");

/** Printed on the English bill. */
const latinText = (max: number) =>
  z
    .string()
    .trim()
    .min(2, "validation.required")
    .max(max, "validation.too_long")
    .regex(/^[\x20-\x7E]+$/, "validation.latin_only");

const listPage = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};

// ───────────── Services (price catalog) ─────────────

export const serviceSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "validation.code_invalid"),
  name: latinText(120),
  nameLocal: z.object({ fa: optionalText(120), ps: optionalText(120) }).default({ fa: null, ps: null }),
  category: optionalText(60),
  /** Short description per language (shown to staff and on the doctor's website profile). */
  description: z.object({ en: plainText(1000), fa: plainText(1000), ps: plainText(1000) }).default({ en: "", fa: "", ps: "" }),
  price: moneySchema,
  /** Appointment length for this service; null = the doctor's slot length. */
  durationMinutes: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().int("validation.invalid").min(5, "validation.duration_invalid").max(480, "validation.duration_invalid").nullable()).default(null),
  isActive: z.boolean().default(true),
  /** Doctors who provide the service; `price` overrides the default price for that doctor. Omit to leave unchanged. */
  doctors: z
    .array(z.object({ doctorId: z.uuid("validation.doctor_not_found"), price: z.preprocess((v) => (v === "" || v === undefined ? null : v), moneySchema.nullable()) }))
    .max(100)
    .refine((list) => new Set(list.map((d) => d.doctorId)).size === list.length, "validation.duplicate")
    .optional(),
});
export const updateServiceSchema = serviceSchema.partial();
export type PricedServiceInput = z.input<typeof serviceSchema>;

export const serviceListQuerySchema = z.object({
  ...listPage,
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  doctorId: z.uuid().optional(),
  status: z.enum(["active", "inactive"]).optional(),
});
export type ServiceListQuery = z.infer<typeof serviceListQuerySchema>;

// ───────────── Invoices ─────────────

export const invoiceItemSchema = z.object({
  serviceId: z.preprocess((v) => (v === "" ? null : (v ?? null)), z.uuid().nullable()),
  description: latinText(200),
  quantity: z.coerce.number().int("validation.number_invalid").min(1, "validation.out_of_range").max(1000, "validation.out_of_range").default(1),
  unitPrice: moneySchema,
});

export const createInvoiceSchema = z.object({
  patientId: z.uuid("validation.patient_required"),
  visitId: z.preprocess((v) => (v === "" ? null : (v ?? null)), z.uuid().nullable()),
  items: z.array(invoiceItemSchema).min(1, "validation.items_required").max(30),
  discount: moneySchema.default("0.00"),
  notes: optionalText(500),
});
export type CreateInvoiceInput = z.input<typeof createInvoiceSchema>;

export const voidInvoiceSchema = z.object({ reason });

export const INVOICE_STATUSES = ["issued", "partially_paid", "paid", "void"] as const;
export type InvoiceStatusKey = (typeof INVOICE_STATUSES)[number];

export const invoiceListQuerySchema = z.object({
  ...listPage,
  patientId: z.uuid().optional(),
  status: z.enum([...INVOICE_STATUSES, "outstanding"]).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  q: z.string().trim().max(80).optional(),
});

// ───────────── Payments ─────────────

export const allocationSchema = z.object({ invoiceId: z.uuid(), amount: positiveMoneySchema });

export const createPaymentSchema = z.object({
  patientId: z.uuid("validation.patient_required"),
  paymentMethodId: z.uuid("validation.method_required"),
  amount: positiveMoneySchema,
  reference: optionalText(100),
  notes: optionalText(300),
  /** Which invoices this money pays. Left out: the oldest unpaid invoices first. Anything left over stays as credit. */
  allocations: z.array(allocationSchema).max(30).optional(),
});
export type CreatePaymentInput = z.input<typeof createPaymentSchema>;

export const reversePaymentSchema = z.object({ reason });
export const refundSchema = z.object({ amount: positiveMoneySchema, reason });

export const paymentListQuerySchema = z.object({
  ...listPage,
  patientId: z.uuid().optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  q: z.string().trim().max(80).optional(),
});

// ───────────── Expenses ─────────────

export const expenseSchema = z.object({
  categoryId: z.uuid("validation.category_required"),
  paymentMethodId: z.preprocess((v) => (v === "" ? null : (v ?? null)), z.uuid().nullable()),
  amount: positiveMoneySchema,
  spentOn: isoDateSchema,
  description: z.string().trim().min(2, "validation.required").max(300, "validation.too_long"),
  vendor: optionalText(120),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

export const reverseExpenseSchema = z.object({ reason });

export const expenseListQuerySchema = z.object({
  ...listPage,
  categoryId: z.uuid().optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

// ───────────── Ledger, balances ─────────────

export const LEDGER_KINDS = ["payment", "payment_reversal", "refund", "expense", "expense_reversal"] as const;
export type LedgerKindKey = (typeof LEDGER_KINDS)[number];

export const ledgerQuerySchema = z.object({
  ...listPage,
  kind: z.enum(LEDGER_KINDS).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export const balanceQuerySchema = z.object({
  ...listPage,
  q: z.string().trim().max(80).optional(),
});

export const billingSummaryQuerySchema = z.object({ date: isoDateSchema.optional() });

// ───────────── Shapes returned by the API ─────────────

export interface BillingPatientRef {
  id: string;
  patientCode: string;
  nameLatin: string | null;
  nameLocal: string | null;
  phone: string | null;
}

export interface ServiceView {
  id: string;
  code: string;
  name: string;
  nameLocal: { fa?: string | null; ps?: string | null };
  category: string | null;
  description: { en?: string; fa?: string; ps?: string };
  price: string;
  durationMinutes: number | null;
  isActive: boolean;
  /** Doctors who provide it; `price` is that doctor's own price (null = the default price). */
  doctors: { id: string; nameLatin: string; nameLocal: Record<string, string>; price: string | null }[];
}

export interface PaymentMethodView {
  id: string;
  key: string;
  printLabel: string;
  name: Record<string, string>;
}

export interface InvoiceView {
  id: string;
  invoiceNo: string;
  issuedAt: string;
  status: InvoiceStatusKey | "draft";
  subtotal: string;
  discount: string;
  total: string;
  paid: string;
  balanceDue: string;
  notes: string | null;
  patient: BillingPatientRef;
  visit: { id: string; visitNo: string } | null;
  items: { id: string; serviceId: string | null; description: string; quantity: number; unitPrice: string; amount: string }[];
  payments: { paymentId: string; receiptNo: string | null; amount: string; receivedAt: string }[];
  voided: { at: string; reason: string | null; by: string | null } | null;
}

export interface PaymentView {
  id: string;
  amount: string;
  receivedAt: string;
  status: "completed" | "reversed";
  method: PaymentMethodView;
  reference: string | null;
  notes: string | null;
  receiptNo: string | null;
  patient: BillingPatientRef;
  allocations: { invoiceId: string; invoiceNo: string; amount: string; invoiceVoid: boolean }[];
  refunds: { id: string; amount: string; reason: string; refundedAt: string }[];
  /** Money of this payment that pays no (non-void) invoice and was not refunded. */
  credit: string;
  reversalReason: string | null;
  receivedBy: string | null;
}

export interface ExpenseCategoryView {
  id: string;
  key: string;
  name: Record<string, string>;
}

export interface ExpenseView {
  id: string;
  category: ExpenseCategoryView;
  method: PaymentMethodView | null;
  amount: string;
  spentAt: string;
  description: string;
  vendor: string | null;
  status: "recorded" | "reversed";
  reversalReason: string | null;
  recordedBy: string | null;
}

export interface LedgerRow {
  id: string;
  occurredAt: string;
  kind: LedgerKindKey;
  direction: "in" | "out";
  amount: string;
  reason: string | null;
  reference: { type: "payment" | "refund" | "expense"; id: string; label: string } | null;
  patient: BillingPatientRef | null;
  by: string | null;
}

export interface BalanceRow {
  patient: BillingPatientRef;
  totalInvoiced: string;
  totalPaid: string;
  balance: string;
  credit: string;
}

export interface PatientBillingView {
  balance: string;
  totalInvoiced: string;
  totalPaid: string;
  credit: string;
  invoices: InvoiceView[];
  payments: PaymentView[];
}

export interface BillingSummaryView {
  date: string;
  paymentsIn: string;
  refundsOut: string;
  reversals: string;
  expensesOut: string;
  net: string;
  invoicesIssued: number;
  outstanding: string;
  currency: string;
}

/** Everything the English outpatient bill (Part G2) needs. */
export interface ReceiptPrintView {
  receiptNo: string;
  issuedAt: string;
  status: "completed" | "reversed";
  printCount: number;
  currency: string;
  clinic: { name: string; logoUrl: string | null; address: string; phones: string[]; email: string };
  patient: {
    patientCode: string;
    title: string | null;
    nameLatin: string;
    guardianRelation: string | null;
    guardianNameLatin: string | null;
    ageYears: number | null;
    sex: string;
    phone: string | null;
  };
  visit: { visitNo: string; consultant: string } | null;
  lines: { description: string; quantity: number; amount: string }[];
  total: string;
  discount: string;
  paid: string;
  balanceDue: string;
  amountInWords: string;
  paymentLabel: string;
  receivedBy: string | null;
}
