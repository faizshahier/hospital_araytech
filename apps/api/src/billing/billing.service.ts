import { HttpStatus, Injectable } from "@nestjs/common";
import {
  PERMISSIONS,
  addMoney,
  amountInWordsEn,
  fromZonedWallTime,
  minorToMoney,
  moneyToMinor,
  toJalaliInZone,
  type BalanceRow,
  type BillingPatientRef,
  type BillingSummaryView,
  type ExpenseCategoryView,
  type ExpenseView,
  type InvoiceView,
  type LedgerRow,
  type PatientBillingView,
  type PaymentMethodView,
  type PaymentView,
  type ReceiptPrintView,
} from "@arya-hms/shared";
import {
  balanceQuerySchema,
  billingSummaryQuerySchema,
  createInvoiceSchema,
  createPaymentSchema,
  expenseListQuerySchema,
  expenseSchema,
  invoiceListQuerySchema,
  ledgerQuerySchema,
  paymentListQuerySchema,
  refundSchema,
} from "@arya-hms/shared";
import { Prisma, nextDocumentNumber } from "@arya-hms/db";
import { z } from "zod";
import { AppError } from "../common/app-error";
import { Page, skipTake } from "../common/page";
import { ActivityService } from "../audit/activity.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.types";
import { mediaUrl } from "../cms/cms-document.service";
import { kabulToday } from "../medical/medical.service";
import { ageInYears } from "../patients/patients.service";
import { PrismaService, type ScopedTx } from "../prisma/prisma.service";

type Out<T extends z.ZodType> = z.output<T>;

const D = (v: string) => new Prisma.Decimal(v);
const s = (d: Prisma.Decimal | null | undefined) => (d == null ? "0.00" : d.toFixed(2));
const minor = (d: Prisma.Decimal | string) => moneyToMinor(typeof d === "string" ? d : d.toFixed(2));
const sumMinor = (values: (Prisma.Decimal | string)[]) => values.reduce((acc, v) => acc + minor(v), 0n);

/** Start of a Kabul calendar day as a UTC instant. */
function dayStart(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return fromZonedWallTime({ year: y, month: m, day: d });
}
function nextDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
const dateRange = (from?: string, to?: string) =>
  from || to ? { ...(from ? { gte: dayStart(from) } : {}), ...(to ? { lt: dayStart(nextDay(to)) } : {}) } : undefined;

const patientSelect = { select: { id: true, patientCode: true, nameLatin: true, nameLocal: true, phone: true } } as const;
const patientRef = (p: BillingPatientRef): BillingPatientRef => ({ id: p.id, patientCode: p.patientCode, nameLatin: p.nameLatin, nameLocal: p.nameLocal, phone: p.phone });

const invoiceInclude = {
  patient: patientSelect,
  visit: { select: { id: true, visitNo: true } },
  items: { orderBy: { sortOrder: "asc" } },
  allocations: { include: { payment: { select: { id: true, status: true, receivedAt: true, receipt: { select: { receiptNo: true } } } } }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.InvoiceInclude;

const paymentInclude = {
  patient: patientSelect,
  paymentMethod: true,
  receipt: { select: { receiptNo: true } },
  allocations: { include: { invoice: { select: { id: true, invoiceNo: true, status: true } } }, orderBy: { createdAt: "asc" } },
  refunds: { orderBy: { refundedAt: "asc" } },
} satisfies Prisma.PaymentInclude;

type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;
type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

/** Patient-search filter used by invoice and payment lists. */
function patientSearch(q: string): Prisma.PatientWhereInput {
  const digits = q.replace(/\D/g, "");
  return {
    OR: [
      { patientCode: { equals: q.toUpperCase() } },
      { nameLatin: { contains: q, mode: "insensitive" } },
      { nameLocal: { contains: q, mode: "insensitive" } },
      ...(digits.length >= 4 ? [{ phone: { contains: digits.slice(-9) } }] : []),
    ],
  };
}

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── Helpers ─────────────

  private async names(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) return new Map();
    const rows = await this.prisma.db.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }

  private async mainBranchId(client: ScopedTx | PrismaService["db"] = this.prisma.db): Promise<string> {
    const b = await (client as PrismaService["db"]).clinicBranch.findFirst({ where: { isActive: true }, orderBy: [{ isMain: "desc" }, { createdAt: "asc" }], select: { id: true } });
    if (!b) throw AppError.conflict({ reason: "no_branch" });
    return b.id;
  }

  /** All money changes for one patient run one at a time (two desks cannot over-allocate the same invoice or credit). */
  private async lockPatient(tx: ScopedTx, patientId: string) {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`billing:${patientId}`})::bigint)`;
  }

  private method(m: Prisma.PaymentMethodGetPayload<object>): PaymentMethodView {
    return { id: m.id, key: m.key, printLabel: m.printLabel, name: m.name as Record<string, string> };
  }

  private invoice(i: InvoiceRow, names: Map<string, string>): InvoiceView {
    const live = i.allocations.filter((a) => a.payment.status === "completed");
    const paid = sumMinor(live.map((a) => a.amount));
    return {
      id: i.id,
      invoiceNo: i.invoiceNo,
      issuedAt: i.issuedAt.toISOString(),
      status: i.status,
      subtotal: s(i.subtotal),
      discount: s(i.discount),
      total: s(i.total),
      paid: minorToMoney(paid),
      balanceDue: i.status === "void" ? "0.00" : minorToMoney(minor(i.total) - paid),
      notes: i.notes,
      patient: patientRef(i.patient),
      visit: i.visit,
      items: i.items.map((x) => ({ id: x.id, serviceId: x.serviceId, description: x.description, quantity: x.quantity, unitPrice: s(x.unitPrice), amount: s(x.amount) })),
      payments: live.map((a) => ({ paymentId: a.payment.id, receiptNo: a.payment.receipt?.receiptNo ?? null, amount: s(a.amount), receivedAt: a.payment.receivedAt.toISOString() })),
      voided: i.voidedAt ? { at: i.voidedAt.toISOString(), reason: i.voidReason, by: i.voidedById ? (names.get(i.voidedById) ?? null) : null } : null,
    };
  }

  /** Money of a payment that pays no live invoice and was not refunded. */
  private creditMinor(p: Pick<PaymentRow, "amount" | "status" | "allocations" | "refunds">): bigint {
    if (p.status !== "completed") return 0n;
    return minor(p.amount) - sumMinor(p.allocations.filter((a) => a.invoice.status !== "void").map((a) => a.amount)) - sumMinor(p.refunds.map((r) => r.amount));
  }

  private payment(p: PaymentRow, names: Map<string, string>): PaymentView {
    return {
      id: p.id,
      amount: s(p.amount),
      receivedAt: p.receivedAt.toISOString(),
      status: p.status,
      method: this.method(p.paymentMethod),
      reference: p.reference,
      notes: p.notes,
      receiptNo: p.receipt?.receiptNo ?? null,
      patient: patientRef(p.patient),
      allocations: p.allocations.map((a) => ({ invoiceId: a.invoice.id, invoiceNo: a.invoice.invoiceNo, amount: s(a.amount), invoiceVoid: a.invoice.status === "void" })),
      refunds: p.refunds.map((r) => ({ id: r.id, amount: s(r.amount), reason: r.reason, refundedAt: r.refundedAt.toISOString() })),
      credit: minorToMoney(this.creditMinor(p)),
      reversalReason: p.reversalReason,
      receivedBy: p.createdById ? (names.get(p.createdById) ?? null) : null,
    };
  }

  private async presentInvoices(rows: InvoiceRow[]) {
    const names = await this.names(rows.map((r) => r.voidedById));
    return rows.map((r) => this.invoice(r, names));
  }

  private async presentPayments(rows: PaymentRow[]) {
    const names = await this.names(rows.map((r) => r.createdById));
    return rows.map((r) => this.payment(r, names));
  }

  /** Recalculate issued / partially_paid / paid from the allocations of completed payments. */
  private async refreshInvoiceStatus(tx: ScopedTx, invoiceIds: string[]) {
    for (const id of new Set(invoiceIds)) {
      const inv = await tx.invoice.findUnique({
        where: { id },
        select: { status: true, total: true, allocations: { select: { amount: true, payment: { select: { status: true } } } } },
      });
      if (!inv || inv.status === "void" || inv.status === "draft") continue;
      const paid = sumMinor(inv.allocations.filter((a) => a.payment.status === "completed").map((a) => a.amount));
      const total = minor(inv.total);
      const status = paid <= 0n ? "issued" : paid >= total ? "paid" : "partially_paid";
      if (status !== inv.status) await tx.invoice.update({ where: { id }, data: { status } });
    }
  }

  /** What is still owed on an invoice, inside the transaction. */
  private async invoiceDue(tx: ScopedTx, invoiceId: string, patientId: string): Promise<bigint> {
    const inv = await tx.invoice.findFirst({
      where: { id: invoiceId, patientId },
      select: { status: true, total: true, allocations: { select: { amount: true, payment: { select: { status: true } } } } },
    });
    if (!inv) throw AppError.validation([{ path: "allocations", message: "validation.invoice_not_found" }]);
    if (inv.status === "void") throw new AppError("INVOICE_VOID", HttpStatus.CONFLICT, { invoiceId });
    return minor(inv.total) - sumMinor(inv.allocations.filter((a) => a.payment.status === "completed").map((a) => a.amount));
  }

  async paymentMethods(): Promise<PaymentMethodView[]> {
    const rows = await this.prisma.db.paymentMethod.findMany({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    return rows.map((m) => this.method(m));
  }

  // ───────────── Invoices ─────────────

  async invoices(q: Out<typeof invoiceListQuerySchema>): Promise<Page<InvoiceView>> {
    const where: Prisma.InvoiceWhereInput = {
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(q.status === "outstanding" ? { status: { in: ["issued", "partially_paid"] } } : q.status ? { status: q.status } : { status: { not: "draft" } }),
      ...(dateRange(q.from, q.to) ? { issuedAt: dateRange(q.from, q.to) } : {}),
      ...(q.q ? { OR: [{ invoiceNo: { equals: q.q.toUpperCase() } }, { patient: patientSearch(q.q) }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.invoice.findMany({ where, include: invoiceInclude, orderBy: { issuedAt: "desc" }, ...skipTake(q) }),
      this.prisma.db.invoice.count({ where }),
    ]);
    return Page.of(await this.presentInvoices(rows), total, q);
  }

  async getInvoice(id: string): Promise<InvoiceView> {
    const row = await this.prisma.db.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!row) throw AppError.notFound();
    return (await this.presentInvoices([row]))[0]!;
  }

  async createInvoice(input: Out<typeof createInvoiceSchema>, actor: AuthUser): Promise<InvoiceView> {
    const patient = await this.prisma.db.patient.findUnique({ where: { id: input.patientId }, select: { id: true } });
    if (!patient) throw AppError.validation([{ path: "patientId", message: "validation.patient_not_found" }]);
    if (input.visitId) {
      const v = await this.prisma.db.patientVisit.findFirst({ where: { id: input.visitId, patientId: input.patientId }, select: { id: true } });
      if (!v) throw AppError.validation([{ path: "visitId", message: "validation.visit_not_found" }]);
    }
    const serviceIds = input.items.map((i) => i.serviceId).filter((x): x is string => !!x);
    if (serviceIds.length) {
      const found = new Set((await this.prisma.db.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true } })).map((x) => x.id));
      const bad = input.items.flatMap((i, n) => (i.serviceId && !found.has(i.serviceId) ? [{ path: `items.${n}.serviceId`, message: "validation.service_not_found" }] : []));
      if (bad.length) throw AppError.validation(bad);
    }
    const lines = input.items.map((i, n) => ({ ...i, amountMinor: minor(i.unitPrice) * BigInt(i.quantity), sortOrder: n }));
    const subtotal = lines.reduce((a, l) => a + l.amountMinor, 0n);
    const discount = minor(input.discount);
    if (discount > subtotal) throw AppError.validation([{ path: "discount", message: "validation.discount_too_large" }]);

    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.lockPatient(tx, input.patientId);
      const { jy } = toJalaliInZone(new Date());
      const invoiceNo = await nextDocumentNumber(tx, actor.clinicId, "invoice_no", { year: jy });
      return tx.invoice.create({
        data: {
          branchId: await this.mainBranchId(tx),
          patientId: input.patientId,
          visitId: input.visitId,
          invoiceNo,
          status: "issued",
          subtotal: D(minorToMoney(subtotal)),
          discount: D(minorToMoney(discount)),
          total: D(minorToMoney(subtotal - discount)),
          notes: input.notes,
          createdById: actor.id,
          items: {
            createMany: {
              data: lines.map((l) => ({
                clinicId: actor.clinicId,
                serviceId: l.serviceId,
                description: l.description,
                quantity: l.quantity,
                unitPrice: D(l.unitPrice),
                amount: D(minorToMoney(l.amountMinor)),
                sortOrder: l.sortOrder,
              })),
            },
          },
        } as Prisma.InvoiceUncheckedCreateInput,
        include: invoiceInclude,
      });
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "invoice", entityId: row.id, after: { invoiceNo: row.invoiceNo, total: s(row.total) } });
    return (await this.presentInvoices([row]))[0]!;
  }

  /** Voiding keeps the invoice for the record; money already applied to it becomes the patient's credit. */
  async voidInvoice(id: string, reason: string, actor: AuthUser): Promise<InvoiceView> {
    const current = await this.prisma.db.invoice.findUnique({ where: { id }, select: { patientId: true, status: true } });
    if (!current) throw AppError.notFound();
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.lockPatient(tx, current.patientId);
      const res = await tx.invoice.updateMany({
        where: { id, status: { not: "void" } },
        data: { status: "void", voidedAt: new Date(), voidReason: reason, voidedById: actor.id, updatedById: actor.id },
      });
      if (!res.count) throw new AppError("INVOICE_VOID", HttpStatus.CONFLICT);
      return tx.invoice.findUniqueOrThrow({ where: { id }, include: invoiceInclude });
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "update", entityType: "invoice", entityId: id, before: { status: current.status }, after: { status: "void", reason } });
    return (await this.presentInvoices([row]))[0]!;
  }

  // ───────────── Payments ─────────────

  async payments(q: Out<typeof paymentListQuerySchema>): Promise<Page<PaymentView>> {
    const where: Prisma.PaymentWhereInput = {
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(dateRange(q.from, q.to) ? { receivedAt: dateRange(q.from, q.to) } : {}),
      ...(q.q ? { OR: [{ receipt: { receiptNo: { equals: q.q.toUpperCase() } } }, { patient: patientSearch(q.q) }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.payment.findMany({ where, include: paymentInclude, orderBy: { receivedAt: "desc" }, ...skipTake(q) }),
      this.prisma.db.payment.count({ where }),
    ]);
    return Page.of(await this.presentPayments(rows), total, q);
  }

  async getPayment(id: string): Promise<PaymentView> {
    const row = await this.prisma.db.payment.findUnique({ where: { id }, include: paymentInclude });
    if (!row) throw AppError.notFound();
    return (await this.presentPayments([row]))[0]!;
  }

  async receivePayment(input: Out<typeof createPaymentSchema>, actor: AuthUser): Promise<PaymentView> {
    const patient = await this.prisma.db.patient.findUnique({ where: { id: input.patientId }, select: { id: true } });
    if (!patient) throw AppError.validation([{ path: "patientId", message: "validation.patient_not_found" }]);
    const method = await this.prisma.db.paymentMethod.findFirst({ where: { id: input.paymentMethodId, isActive: true }, select: { id: true } });
    if (!method) throw AppError.validation([{ path: "paymentMethodId", message: "validation.method_required" }]);
    const amount = minor(input.amount);

    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.lockPatient(tx, input.patientId);

      // Which invoices get this money.
      let plan: { invoiceId: string; amount: bigint }[] = [];
      if (input.allocations) {
        const merged = new Map<string, bigint>();
        for (const a of input.allocations) merged.set(a.invoiceId, (merged.get(a.invoiceId) ?? 0n) + minor(a.amount));
        for (const [invoiceId, want] of merged) {
          const due = await this.invoiceDue(tx, invoiceId, input.patientId);
          if (want > due) throw new AppError("ALLOCATION_TOO_LARGE", HttpStatus.CONFLICT, { invoiceId, due: minorToMoney(due) });
          plan.push({ invoiceId, amount: want });
        }
        const planned = plan.reduce((a, p) => a + p.amount, 0n);
        if (planned > amount) throw AppError.validation([{ path: "allocations", message: "validation.allocations_exceed_amount" }]);
      } else {
        // Oldest unpaid invoices first; anything left over stays as the patient's credit.
        const open = await tx.invoice.findMany({
          where: { patientId: input.patientId, status: { in: ["issued", "partially_paid"] } },
          orderBy: { issuedAt: "asc" },
          select: { id: true, total: true, allocations: { select: { amount: true, payment: { select: { status: true } } } } },
        });
        let left = amount;
        for (const inv of open) {
          if (left <= 0n) break;
          const due = minor(inv.total) - sumMinor(inv.allocations.filter((a) => a.payment.status === "completed").map((a) => a.amount));
          if (due <= 0n) continue;
          const take = due < left ? due : left;
          plan.push({ invoiceId: inv.id, amount: take });
          left -= take;
        }
      }
      plan = plan.filter((p) => p.amount > 0n);

      const branchId = await this.mainBranchId(tx);
      const payment = await tx.payment.create({
        data: {
          branchId,
          patientId: input.patientId,
          paymentMethodId: input.paymentMethodId,
          amount: D(input.amount),
          reference: input.reference,
          notes: input.notes,
          createdById: actor.id,
          allocations: { createMany: { data: plan.map((p) => ({ clinicId: actor.clinicId, invoiceId: p.invoiceId, amount: D(minorToMoney(p.amount)), createdById: actor.id })) } },
        } as Prisma.PaymentUncheckedCreateInput,
      });
      await tx.financialTransaction.create({
        data: { branchId, kind: "payment", direction: "in", amount: D(input.amount), paymentId: payment.id, createdById: actor.id } as Prisma.FinancialTransactionUncheckedCreateInput,
      });
      const [settings, visitInvoice] = await Promise.all([
        tx.clinicSettings.findFirst({ select: { receiptPrefix: true } }),
        plan.length ? tx.invoice.findFirst({ where: { id: { in: plan.map((p) => p.invoiceId) }, visitId: { not: null } }, select: { visitId: true } }) : null,
      ]);
      const { jy } = toJalaliInZone(new Date());
      await tx.paymentReceipt.create({
        data: {
          paymentId: payment.id,
          patientId: input.patientId,
          visitId: visitInvoice?.visitId ?? null,
          receiptNo: await nextDocumentNumber(tx, actor.clinicId, "receipt_no", { year: jy, prefix: settings?.receiptPrefix }),
          amountInWords: amountInWordsEn(input.amount),
          createdById: actor.id,
        } as Prisma.PaymentReceiptUncheckedCreateInput,
      });
      await this.refreshInvoiceStatus(tx, plan.map((p) => p.invoiceId));
      return tx.payment.findUniqueOrThrow({ where: { id: payment.id }, include: paymentInclude });
    });
    await this.activity.log({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "payment.received",
      entityType: "payment",
      entityId: row.id,
      metadata: { amount: input.amount, receiptNo: row.receipt?.receiptNo ?? null },
    });
    await this.notifications.notifyPermission(
      actor.clinicId,
      [PERMISSIONS.REPORTS_FINANCIAL],
      { type: "payment.received", params: { amount: input.amount, receiptNo: row.receipt?.receiptNo ?? "" }, entityType: "payment", entityId: row.id },
      actor.id,
    );
    return (await this.presentPayments([row]))[0]!;
  }

  /** Apply a payment's leftover credit to an invoice of the same patient. */
  async allocate(paymentId: string, invoiceId: string, amountText: string, actor: AuthUser): Promise<PaymentView> {
    const current = await this.prisma.db.payment.findUnique({ where: { id: paymentId }, select: { patientId: true } });
    if (!current) throw AppError.notFound();
    const amount = minor(amountText);
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.lockPatient(tx, current.patientId);
      const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: paymentInclude });
      if (p.status !== "completed") throw new AppError("PAYMENT_REVERSED", HttpStatus.CONFLICT);
      if (amount > this.creditMinor(p)) throw new AppError("CREDIT_TOO_SMALL", HttpStatus.CONFLICT, { credit: minorToMoney(this.creditMinor(p)) });
      const due = await this.invoiceDue(tx, invoiceId, p.patientId);
      if (amount > due) throw new AppError("ALLOCATION_TOO_LARGE", HttpStatus.CONFLICT, { invoiceId, due: minorToMoney(due) });
      await tx.paymentAllocation.create({ data: { paymentId, invoiceId, amount: D(amountText), createdById: actor.id } as Prisma.PaymentAllocationUncheckedCreateInput });
      await this.refreshInvoiceStatus(tx, [invoiceId]);
      return tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: paymentInclude });
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "payment_allocation", entityId: paymentId, after: { invoiceId, amount: amountText } });
    return (await this.presentPayments([row]))[0]!;
  }

  /** A payment entered by mistake: it stays in the books, marked reversed, with a reversing ledger entry. */
  async reversePayment(id: string, reason: string, actor: AuthUser): Promise<PaymentView> {
    const current = await this.prisma.db.payment.findUnique({ where: { id }, select: { patientId: true } });
    if (!current) throw AppError.notFound();
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.lockPatient(tx, current.patientId);
      const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { ...paymentInclude, ledger: { where: { kind: "payment" }, select: { id: true } } } });
      if (p.status !== "completed") throw new AppError("PAYMENT_REVERSED", HttpStatus.CONFLICT);
      if (p.refunds.length) throw new AppError("PAYMENT_HAS_REFUNDS", HttpStatus.CONFLICT);
      await tx.payment.update({ where: { id }, data: { status: "reversed", reversalReason: reason, updatedById: actor.id } });
      await tx.financialTransaction.create({
        data: {
          branchId: p.branchId,
          kind: "payment_reversal",
          direction: "out",
          amount: p.amount,
          paymentId: id,
          reversalOfId: p.ledger[0]?.id ?? null,
          reason,
          createdById: actor.id,
        } as Prisma.FinancialTransactionUncheckedCreateInput,
      });
      await this.refreshInvoiceStatus(tx, p.allocations.map((a) => a.invoiceId));
      return tx.payment.findUniqueOrThrow({ where: { id }, include: paymentInclude });
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "update", entityType: "payment", entityId: id, before: { status: "completed" }, after: { status: "reversed", reason } });
    return (await this.presentPayments([row]))[0]!;
  }

  /** Give money back. Only money that pays no live invoice can be refunded (void the invoice first if needed). */
  async refund(id: string, input: Out<typeof refundSchema>, actor: AuthUser): Promise<PaymentView> {
    const current = await this.prisma.db.payment.findUnique({ where: { id }, select: { patientId: true } });
    if (!current) throw AppError.notFound();
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      await this.lockPatient(tx, current.patientId);
      const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: paymentInclude });
      if (p.status !== "completed") throw new AppError("PAYMENT_REVERSED", HttpStatus.CONFLICT);
      const credit = this.creditMinor(p);
      if (minor(input.amount) > credit) throw new AppError("CREDIT_TOO_SMALL", HttpStatus.CONFLICT, { credit: minorToMoney(credit) });
      const refund = await tx.refund.create({ data: { paymentId: id, amount: D(input.amount), reason: input.reason, createdById: actor.id } as Prisma.RefundUncheckedCreateInput });
      await tx.financialTransaction.create({
        data: { branchId: p.branchId, kind: "refund", direction: "out", amount: D(input.amount), paymentId: id, refundId: refund.id, reason: input.reason, createdById: actor.id } as Prisma.FinancialTransactionUncheckedCreateInput,
      });
      return tx.payment.findUniqueOrThrow({ where: { id }, include: paymentInclude });
    });
    await this.activity.log({ clinicId: actor.clinicId, actorId: actor.id, action: "payment.refunded", entityType: "payment", entityId: id, metadata: { amount: input.amount } });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "refund", entityId: id, after: { amount: input.amount, reason: input.reason } });
    return (await this.presentPayments([row]))[0]!;
  }

  // ───────────── Patient billing, balances, summary ─────────────

  async patientBilling(patientId: string): Promise<PatientBillingView> {
    const patient = await this.prisma.db.patient.findUnique({ where: { id: patientId }, select: { id: true, clinicId: true } });
    if (!patient) throw AppError.notFound();
    const [invoices, payments, bal] = await Promise.all([
      this.prisma.db.invoice.findMany({ where: { patientId, status: { not: "draft" } }, include: invoiceInclude, orderBy: { issuedAt: "desc" }, take: 200 }),
      this.prisma.db.payment.findMany({ where: { patientId }, include: paymentInclude, orderBy: { receivedAt: "desc" }, take: 200 }),
      this.prisma.base.$queryRaw<{ total_invoiced: string; total_paid: string; balance: string }[]>`
        SELECT total_invoiced::text, total_paid::text, balance::text FROM v_patient_balances
        WHERE patient_id = ${patientId}::uuid AND clinic_id = ${patient.clinicId}::uuid`,
    ]);
    const p = await this.presentPayments(payments);
    return {
      balance: bal[0]?.balance ?? "0.00",
      totalInvoiced: bal[0]?.total_invoiced ?? "0.00",
      totalPaid: bal[0]?.total_paid ?? "0.00",
      credit: addMoney("0.00", ...p.map((x) => x.credit)),
      invoices: await this.presentInvoices(invoices),
      payments: p,
    };
  }

  async balances(q: Out<typeof balanceQuerySchema>, clinicId: string): Promise<Page<BalanceRow>> {
    const like = q.q ? `%${q.q}%` : null;
    const filter = like
      ? Prisma.sql`AND (p.patient_code ILIKE ${like} OR p.name_latin ILIKE ${like} OR p.name_local ILIKE ${like} OR p.phone ILIKE ${like})`
      : Prisma.empty;
    const rows = await this.prisma.base.$queryRaw<
      { id: string; patient_code: string; name_latin: string; name_local: string | null; phone: string | null; total_invoiced: string; total_paid: string; balance: string; total: bigint }[]
    >`
      SELECT p.id, p.patient_code, p.name_latin, p.name_local, p.phone,
             b.total_invoiced::text, b.total_paid::text, b.balance::text, COUNT(*) OVER () AS total
      FROM v_patient_balances b JOIN patients p ON p.id = b.patient_id
      WHERE b.clinic_id = ${clinicId}::uuid AND b.balance > 0 ${filter}
      ORDER BY b.balance DESC, p.patient_code
      OFFSET ${(q.page - 1) * q.pageSize} LIMIT ${q.pageSize}`;
    const ids = rows.map((r) => r.id);
    const credits = new Map<string, string>();
    if (ids.length) {
      const pays = await this.prisma.db.payment.findMany({ where: { patientId: { in: ids }, status: "completed" }, include: paymentInclude });
      for (const pay of pays) credits.set(pay.patientId, minorToMoney(minor(credits.get(pay.patientId) ?? "0.00") + this.creditMinor(pay)));
    }
    return Page.of(
      rows.map((r) => ({
        patient: { id: r.id, patientCode: r.patient_code, nameLatin: r.name_latin, nameLocal: r.name_local, phone: r.phone },
        totalInvoiced: r.total_invoiced,
        totalPaid: r.total_paid,
        balance: r.balance,
        credit: credits.get(r.id) ?? "0.00",
      })),
      Number(rows[0]?.total ?? 0),
      q,
    );
  }

  async summary(q: Out<typeof billingSummaryQuerySchema>, clinicId: string): Promise<BillingSummaryView> {
    const date = q.date ?? kabulToday();
    const [totals, outstanding, clinic, invoicesIssued] = await Promise.all([
      this.prisma.base.$queryRaw<{ payments_in: string; payment_reversals: string; refunds_out: string; expenses_out: string; expense_reversals: string; net: string }[]>`
        SELECT payments_in::text, payment_reversals::text, refunds_out::text, expenses_out::text, expense_reversals::text, net::text
        FROM v_daily_totals WHERE clinic_id = ${clinicId}::uuid AND day = ${date}::date`,
      this.prisma.base.$queryRaw<{ sum: string | null }[]>`
        SELECT SUM(balance)::text AS sum FROM v_patient_balances WHERE clinic_id = ${clinicId}::uuid AND balance > 0`,
      this.prisma.base.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { currency: true } }),
      this.prisma.db.invoice.count({ where: { status: { notIn: ["void", "draft"] }, issuedAt: dateRange(date, date) } }),
    ]);
    const t = totals[0];
    return {
      date,
      paymentsIn: t?.payments_in ?? "0.00",
      reversals: t?.payment_reversals ?? "0.00",
      refundsOut: t?.refunds_out ?? "0.00",
      expensesOut: t ? minorToMoney(minor(t.expenses_out) - minor(t.expense_reversals)) : "0.00",
      net: t?.net ?? "0.00",
      invoicesIssued,
      outstanding: outstanding[0]?.sum ?? "0.00",
      currency: clinic.currency,
    };
  }

  // ───────────── Ledger ─────────────

  async ledger(q: Out<typeof ledgerQuerySchema>): Promise<Page<LedgerRow>> {
    const where: Prisma.FinancialTransactionWhereInput = {
      ...(q.kind ? { kind: q.kind } : {}),
      ...(dateRange(q.from, q.to) ? { occurredAt: dateRange(q.from, q.to) } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.financialTransaction.findMany({
        where,
        include: {
          payment: { select: { id: true, receipt: { select: { receiptNo: true } }, patient: patientSelect } },
          refund: { select: { id: true } },
          expense: { select: { id: true, description: true } },
        },
        orderBy: { occurredAt: "desc" },
        ...skipTake(q),
      }),
      this.prisma.db.financialTransaction.count({ where }),
    ]);
    const names = await this.names(rows.map((r) => r.createdById));
    return Page.of(
      rows.map((r) => ({
        id: r.id,
        occurredAt: r.occurredAt.toISOString(),
        kind: r.kind,
        direction: r.direction,
        amount: s(r.amount),
        reason: r.reason,
        reference: r.expense
          ? { type: "expense" as const, id: r.expense.id, label: r.expense.description }
          : r.payment
            ? { type: r.refund ? ("refund" as const) : ("payment" as const), id: r.payment.id, label: r.payment.receipt?.receiptNo ?? "" }
            : null,
        patient: r.payment ? patientRef(r.payment.patient) : null,
        by: r.createdById ? (names.get(r.createdById) ?? null) : null,
      })),
      total,
      q,
    );
  }

  // ───────────── Expenses ─────────────

  private category(c: Prisma.ExpenseCategoryGetPayload<object>): ExpenseCategoryView {
    return { id: c.id, key: c.key, name: c.name as Record<string, string> };
  }

  async categories(): Promise<ExpenseCategoryView[]> {
    const rows = await this.prisma.db.expenseCategory.findMany({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
    return rows.map((c) => this.category(c));
  }

  private expenseView(e: Prisma.ClinicExpenseGetPayload<{ include: { category: true; paymentMethod: true } }>, names: Map<string, string>): ExpenseView {
    return {
      id: e.id,
      category: this.category(e.category),
      method: e.paymentMethod ? this.method(e.paymentMethod) : null,
      amount: s(e.amount),
      spentAt: e.spentAt.toISOString(),
      description: e.description,
      vendor: e.vendor,
      status: e.status,
      reversalReason: e.reversalReason,
      recordedBy: e.createdById ? (names.get(e.createdById) ?? null) : null,
    };
  }

  async expenses(q: Out<typeof expenseListQuerySchema>): Promise<Page<ExpenseView>> {
    const where: Prisma.ClinicExpenseWhereInput = {
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(dateRange(q.from, q.to) ? { spentAt: dateRange(q.from, q.to) } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.clinicExpense.findMany({ where, include: { category: true, paymentMethod: true }, orderBy: { spentAt: "desc" }, ...skipTake(q) }),
      this.prisma.db.clinicExpense.count({ where }),
    ]);
    const names = await this.names(rows.map((r) => r.createdById));
    return Page.of(rows.map((r) => this.expenseView(r, names)), total, q);
  }

  async createExpense(input: Out<typeof expenseSchema>, actor: AuthUser): Promise<ExpenseView> {
    if (input.spentOn > kabulToday()) throw AppError.validation([{ path: "spentOn", message: "validation.date_in_future" }]);
    const category = await this.prisma.db.expenseCategory.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
    if (!category) throw AppError.validation([{ path: "categoryId", message: "validation.category_required" }]);
    if (input.paymentMethodId) {
      const m = await this.prisma.db.paymentMethod.findFirst({ where: { id: input.paymentMethodId }, select: { id: true } });
      if (!m) throw AppError.validation([{ path: "paymentMethodId", message: "validation.method_required" }]);
    }
    // An expense dated today keeps the current time; a past date is recorded at noon Kabul time that day.
    const spentAt = input.spentOn === kabulToday() ? new Date() : new Date(dayStart(input.spentOn).getTime() + 12 * 3600_000);
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      const branchId = await this.mainBranchId(tx);
      const e = await tx.clinicExpense.create({
        data: {
          branchId,
          categoryId: input.categoryId,
          paymentMethodId: input.paymentMethodId,
          amount: D(input.amount),
          spentAt,
          description: input.description,
          vendor: input.vendor,
          createdById: actor.id,
        } as Prisma.ClinicExpenseUncheckedCreateInput,
        include: { category: true, paymentMethod: true },
      });
      await tx.financialTransaction.create({
        data: { branchId, occurredAt: spentAt, kind: "expense", direction: "out", amount: D(input.amount), expenseId: e.id, createdById: actor.id } as Prisma.FinancialTransactionUncheckedCreateInput,
      });
      return e;
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "create", entityType: "expense", entityId: row.id, after: { amount: input.amount, categoryId: input.categoryId } });
    return this.expenseView(row, await this.names([row.createdById]));
  }

  async reverseExpense(id: string, reason: string, actor: AuthUser): Promise<ExpenseView> {
    const row = await this.prisma.db.$transaction(async (tx: ScopedTx) => {
      const e = await tx.clinicExpense.findUnique({ where: { id }, include: { ledger: { where: { kind: "expense" }, select: { id: true } } } });
      if (!e) throw AppError.notFound();
      const res = await tx.clinicExpense.updateMany({ where: { id, status: "recorded" }, data: { status: "reversed", reversalReason: reason, updatedById: actor.id } });
      if (!res.count) throw new AppError("EXPENSE_REVERSED", HttpStatus.CONFLICT);
      await tx.financialTransaction.create({
        data: { branchId: e.branchId, kind: "expense_reversal", direction: "in", amount: e.amount, expenseId: id, reversalOfId: e.ledger[0]?.id ?? null, reason, createdById: actor.id } as Prisma.FinancialTransactionUncheckedCreateInput,
      });
      return tx.clinicExpense.findUniqueOrThrow({ where: { id }, include: { category: true, paymentMethod: true } });
    });
    await this.audit.record({ clinicId: actor.clinicId, actorId: actor.id, action: "update", entityType: "expense", entityId: id, before: { status: "recorded" }, after: { status: "reversed", reason } });
    return this.expenseView(row, await this.names([row.createdById]));
  }

  // ───────────── Receipt (Part G2) ─────────────

  async receiptPrintView(paymentId: string, actor: AuthUser): Promise<ReceiptPrintView> {
    const p = await this.prisma.db.payment.findUnique({
      where: { id: paymentId },
      include: {
        patient: true,
        paymentMethod: true,
        receipt: { include: { visit: { include: { consultant: { select: { nameLatin: true } } } } } },
        allocations: { include: { invoice: { include: { items: { orderBy: { sortOrder: "asc" } }, visit: { include: { consultant: { select: { nameLatin: true } } } } } } }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!p || !p.receipt) throw AppError.notFound();
    if (!p.patient.nameLatin?.trim()) throw new AppError("PRINT_NAME_REQUIRED", HttpStatus.UNPROCESSABLE_ENTITY, { patientId: p.patientId });

    const invoices = [...new Map(p.allocations.filter((a) => a.invoice.status !== "void").map((a) => [a.invoice.id, a.invoice])).values()];
    const lastAlloc = p.allocations.reduce<Date | null>((m, a) => (!m || a.createdAt > m ? a.createdAt : m), null);
    // Balance due as it stood right after this payment (later payments do not change an old receipt).
    let balanceDue = 0n;
    for (const inv of invoices) {
      const paidUpTo = await this.prisma.db.paymentAllocation.findMany({
        where: { invoiceId: inv.id, payment: { status: "completed" }, ...(lastAlloc ? { createdAt: { lte: lastAlloc } } : {}) },
        select: { amount: true },
      });
      balanceDue += minor(inv.total) - sumMinor(paidUpTo.map((x) => x.amount));
    }
    const lines = invoices.length
      ? invoices.flatMap((inv) => inv.items.map((i) => ({ description: i.description, quantity: i.quantity, amount: s(i.amount) })))
      : [{ description: "Advance payment", quantity: 1, amount: s(p.amount) }];
    const total = invoices.length ? sumMinor(invoices.map((i) => i.subtotal)) : minor(p.amount);
    const discount = sumMinor(invoices.map((i) => i.discount));
    const visit = p.receipt.visit ?? invoices.find((i) => i.visit)?.visit ?? null;

    const [settings, clinic, branch, names] = await Promise.all([
      this.prisma.db.clinicSettings.findFirst({ select: { letterhead: true } }),
      this.prisma.base.clinic.findUniqueOrThrow({ where: { id: actor.clinicId }, select: { name: true, currency: true } }),
      this.prisma.db.clinicBranch.findUnique({ where: { id: p.branchId }, select: { address: true, phone: true } }),
      this.names([p.createdById]),
    ]);
    const lh = (settings?.letterhead ?? {}) as Record<string, unknown>;
    let logoUrl: string | null = null;
    if (typeof lh.logoMediaId === "string") {
      const media = await this.prisma.db.mediaAsset.findUnique({ where: { id: lh.logoMediaId }, select: { storageKey: true } });
      logoUrl = media ? mediaUrl(media.storageKey) : null;
    }
    const phones = Array.isArray(lh.phones) ? (lh.phones as unknown[]).filter((x): x is string => typeof x === "string") : branch?.phone ? [branch.phone] : [];
    const address = typeof lh.address === "string" && lh.address ? lh.address : ((branch?.address as Record<string, string> | null)?.en ?? "");

    return {
      receiptNo: p.receipt.receiptNo,
      issuedAt: p.receipt.issuedAt.toISOString(),
      status: p.status,
      printCount: p.receipt.printCount,
      currency: clinic.currency,
      clinic: { name: clinic.name, logoUrl, address, phones, email: typeof lh.email === "string" ? lh.email : "" },
      patient: {
        patientCode: p.patient.patientCode,
        title: p.patient.title,
        nameLatin: p.patient.nameLatin,
        guardianRelation: p.patient.guardianRelation,
        guardianNameLatin: p.patient.guardianNameLatin,
        ageYears: ageInYears(p.patient),
        sex: p.patient.sex,
        phone: p.patient.phone,
      },
      visit: visit ? { visitNo: visit.visitNo, consultant: visit.consultant.nameLatin } : null,
      lines,
      total: minorToMoney(total),
      discount: minorToMoney(discount),
      paid: s(p.amount),
      balanceDue: minorToMoney(balanceDue > 0n ? balanceDue : 0n),
      amountInWords: p.receipt.amountInWords,
      paymentLabel: p.paymentMethod.printLabel,
      receivedBy: p.createdById ? (names.get(p.createdById) ?? null) : null,
    };
  }

  /** Each print and reprint is counted and logged; reprints are marked DUPLICATE (Part G2/G3). */
  async markReceiptPrinted(paymentId: string, actor: AuthUser): Promise<{ printCount: number; duplicate: boolean }> {
    const receipt = await this.prisma.db.paymentReceipt.findFirst({ where: { paymentId }, select: { id: true, receiptNo: true } });
    if (!receipt) throw AppError.notFound();
    const row = await this.prisma.db.paymentReceipt.update({ where: { id: receipt.id }, data: { printCount: { increment: 1 }, lastPrintedAt: new Date() }, select: { printCount: true } });
    await this.activity.log({
      clinicId: actor.clinicId,
      actorId: actor.id,
      action: "receipt.printed",
      entityType: "payment_receipt",
      entityId: receipt.id,
      metadata: { receiptNo: receipt.receiptNo, duplicate: row.printCount > 1 },
    });
    return { printCount: row.printCount, duplicate: row.printCount > 1 };
  }
}
