import { Throttle } from "@nestjs/throttler";
import { SkipAudit } from "../audit/audit.interceptor";
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, StreamableFile } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import {
  PERMISSIONS,
  allocationSchema,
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
  reverseExpenseSchema,
  reversePaymentSchema,
  voidInvoiceSchema,
} from "@arya-hms/shared";
import { CurrentUser, RequireAnyPermission, RequirePermissions } from "../common/decorators";
import type { AuthUser } from "../auth/auth.types";
import { PdfRenderer } from "../reports/pdf-renderer.service";
import { CatalogService } from "../catalog/catalog.service";
import { BillingService } from "./billing.service";

class ServiceQueryDto extends createZodDto(z.object({ includeInactive: z.preprocess((v) => v === "true" || v === true, z.boolean()).default(false) })) {}
class InvoiceDto extends createZodDto(createInvoiceSchema) {}
class InvoiceListDto extends createZodDto(invoiceListQuerySchema) {}
class VoidDto extends createZodDto(voidInvoiceSchema) {}
class PaymentDto extends createZodDto(createPaymentSchema) {}
class PaymentListDto extends createZodDto(paymentListQuerySchema) {}
class AllocationDto extends createZodDto(allocationSchema) {}
class ReverseDto extends createZodDto(reversePaymentSchema) {}
class RefundDto extends createZodDto(refundSchema) {}
class ExpenseDto extends createZodDto(expenseSchema) {}
class ExpenseListDto extends createZodDto(expenseListQuerySchema) {}
class ReverseExpenseDto extends createZodDto(reverseExpenseSchema) {}
class LedgerDto extends createZodDto(ledgerQuerySchema) {}
class BalanceDto extends createZodDto(balanceQuerySchema) {}
class SummaryDto extends createZodDto(billingSummaryQuerySchema) {}
class ReceiptPdfDto extends createZodDto(z.object({ format: z.enum(["a5", "thermal"]).default("a5") })) {}

@SkipAudit()
@ApiTags("billing")
@Controller("billing")
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly catalog: CatalogService,
  ) {}

  @Get("services")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "Service price catalog (AFN), for invoice forms. Manage services at /services." })
  services(@Query() q: ServiceQueryDto) {
    return this.catalog.all(q.includeInactive);
  }

  @Get("payment-methods")
  @RequireAnyPermission(PERMISSIONS.PAYMENTS_READ, PERMISSIONS.EXPENSES_READ)
  paymentMethods() {
    return this.billing.paymentMethods();
  }

  @Get("summary")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "Money in/out for one day (Kabul) from the ledger, plus total outstanding." })
  summary(@Query() q: SummaryDto, @CurrentUser() user: AuthUser) {
    return this.billing.summary(q, user.clinicId);
  }

  @Get("balances")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "Patients who owe money (from the v_patient_balances view), largest first." })
  balances(@Query() q: BalanceDto, @CurrentUser() user: AuthUser) {
    return this.billing.balances(q, user.clinicId);
  }

  @Get("ledger")
  @RequireAnyPermission(PERMISSIONS.REPORTS_FINANCIAL, PERMISSIONS.EXPENSES_READ)
  @ApiOperation({ summary: "Append-only transaction history: payments, reversals, refunds, expenses." })
  ledger(@Query() q: LedgerDto) {
    return this.billing.ledger(q);
  }

  @Get("patients/:id")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "A patient's invoices, payments, balance and unused credit." })
  patient(@Param("id", ParseUUIDPipe) id: string) {
    return this.billing.patientBilling(id);
  }
}

@SkipAudit()
@ApiTags("billing")
@Controller("invoices")
export class InvoicesController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  list(@Query() q: InvoiceListDto) {
    return this.billing.invoices(q);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PAYMENTS_CREATE)
  @ApiOperation({ summary: "Issue an invoice. Line amounts and totals are calculated by the server." })
  create(@Body() body: InvoiceDto, @CurrentUser() user: AuthUser) {
    return this.billing.createInvoice(body, user);
  }

  @Get(":id")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.billing.getInvoice(id);
  }

  @Post(":id/void")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.PAYMENTS_REVERSE)
  @ApiOperation({ summary: "Void an invoice (kept for the record). Money already applied to it becomes credit." })
  void(@Param("id", ParseUUIDPipe) id: string, @Body() body: VoidDto, @CurrentUser() user: AuthUser) {
    return this.billing.voidInvoice(id, body.reason, user);
  }
}

@SkipAudit()
@ApiTags("billing")
@Controller("payments")
export class PaymentsController {
  constructor(
    private readonly billing: BillingService,
    private readonly pdf: PdfRenderer,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  list(@Query() q: PaymentListDto) {
    return this.billing.payments(q);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PAYMENTS_CREATE)
  @ApiOperation({ summary: "Receive money: allocates to invoices, writes the ledger and issues a numbered receipt, in one transaction." })
  create(@Body() body: PaymentDto, @CurrentUser() user: AuthUser) {
    return this.billing.receivePayment(body, user);
  }

  @Get(":id")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.billing.getPayment(id);
  }

  @Post(":id/allocations")
  @RequirePermissions(PERMISSIONS.PAYMENTS_CREATE)
  @ApiOperation({ summary: "Apply a payment's unused credit to an invoice of the same patient." })
  allocate(@Param("id", ParseUUIDPipe) id: string, @Body() body: AllocationDto, @CurrentUser() user: AuthUser) {
    return this.billing.allocate(id, body.invoiceId, body.amount, user);
  }

  @Post(":id/reverse")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.PAYMENTS_REVERSE)
  @ApiOperation({ summary: "Reverse a payment entered by mistake (reason required). The payment itself is never edited or deleted." })
  reverse(@Param("id", ParseUUIDPipe) id: string, @Body() body: ReverseDto, @CurrentUser() user: AuthUser) {
    return this.billing.reversePayment(id, body.reason, user);
  }

  @Post(":id/refunds")
  @RequirePermissions(PERMISSIONS.PAYMENTS_REFUND)
  @ApiOperation({ summary: "Give money back from a payment's unused credit (reason required)." })
  refund(@Param("id", ParseUUIDPipe) id: string, @Body() body: RefundDto, @CurrentUser() user: AuthUser) {
    return this.billing.refund(id, body, user);
  }

  @Get(":id/receipt")
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "Data for the English outpatient bill / receipt (Part G2)." })
  receipt(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.billing.receiptPrintView(id, user);
  }

  @Get(":id/receipt/pdf")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "The receipt as a PDF (A5 or 80 mm). Counts as a print: later copies are marked DUPLICATE." })
  async receiptPdf(@Param("id", ParseUUIDPipe) id: string, @Query() q: ReceiptPdfDto, @CurrentUser() user: AuthUser) {
    const receipt = await this.billing.receiptPrintView(id, user);
    const body = await this.pdf.render(`/en/admin/print/receipt/${id}?format=${q.format}`, user, q.format === "thermal" ? { rollWidthMm: 80 } : {});
    await this.billing.markReceiptPrinted(id, user);
    return new StreamableFile(body, { type: "application/pdf", disposition: `attachment; filename="${receipt.receiptNo}.pdf"` });
  }

  @Post(":id/receipt/print")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: "Record a print. The second and later prints are marked DUPLICATE." })
  printed(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.billing.markReceiptPrinted(id, user);
  }
}

@SkipAudit()
@ApiTags("billing")
@Controller("expenses")
export class ExpensesController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.EXPENSES_READ)
  list(@Query() q: ExpenseListDto) {
    return this.billing.expenses(q);
  }

  @Get("categories")
  @RequirePermissions(PERMISSIONS.EXPENSES_READ)
  categories() {
    return this.billing.categories();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.EXPENSES_MANAGE)
  @ApiOperation({ summary: "Record an expense (writes the ledger)." })
  create(@Body() body: ExpenseDto, @CurrentUser() user: AuthUser) {
    return this.billing.createExpense(body, user);
  }

  @Post(":id/reverse")
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.EXPENSES_MANAGE)
  @ApiOperation({ summary: "Reverse an expense recorded by mistake (reason required, reversing ledger entry)." })
  reverse(@Param("id", ParseUUIDPipe) id: string, @Body() body: ReverseExpenseDto, @CurrentUser() user: AuthUser) {
    return this.billing.reverseExpense(id, body.reason, user);
  }
}
