"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  BalanceRow,
  BillingSummaryView,
  CreateInvoiceInput,
  CreatePaymentInput,
  ExpenseCategoryView,
  ExpenseInput,
  ExpenseView,
  InvoiceView,
  LedgerRow,
  PatientBillingView,
  PaymentMethodView,
  PaymentView,
  ReceiptPrintView,
  ServiceView,
} from "@arya-hms/shared";
import { call, send } from "./clinic";

const clean = (q: Record<string, unknown>) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== "" && v !== undefined && v !== null));

/** Any money change refreshes every billing view (and the patient profile balance). */
function useInvalidateBilling() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["billing"] });
    void qc.invalidateQueries({ queryKey: ["patients"] });
  };
}

// ───────────── Catalogs ─────────────

export function useServices(includeInactive = false) {
  return useQuery({
    queryKey: ["billing", "services", includeInactive],
    queryFn: () => call<ServiceView[]>("GET", "/api/v1/billing/services", { query: { includeInactive } }),
    staleTime: 60_000,
  });
}

export function usePaymentMethods() {
  return useQuery({ queryKey: ["billing", "methods"], queryFn: () => call<PaymentMethodView[]>("GET", "/api/v1/billing/payment-methods"), staleTime: 300_000 });
}

export function useExpenseCategories() {
  return useQuery({ queryKey: ["billing", "categories"], queryFn: () => call<ExpenseCategoryView[]>("GET", "/api/v1/expenses/categories"), staleTime: 300_000 });
}

// ───────────── Overview ─────────────

export function useBillingSummary(date?: string) {
  return useQuery({ queryKey: ["billing", "summary", date], queryFn: () => call<BillingSummaryView>("GET", "/api/v1/billing/summary", { query: clean({ date }) }) });
}

export function useBalances(query: { q?: string; page: number; pageSize: number }) {
  return useQuery({
    queryKey: ["billing", "balances", query],
    queryFn: () => send<BalanceRow[]>("GET", "/api/v1/billing/balances", { query: clean(query) }),
    placeholderData: keepPreviousData,
  });
}

export function usePatientBilling(patientId: string, enabled = true) {
  return useQuery({ queryKey: ["billing", "patient", patientId], queryFn: () => call<PatientBillingView>("GET", `/api/v1/billing/patients/${patientId}`), enabled });
}

// ───────────── Invoices ─────────────

export function useInvoices(query: { q?: string; status?: string; from?: string; to?: string; page: number; pageSize: number }) {
  return useQuery({
    queryKey: ["billing", "invoices", query],
    queryFn: () => send<InvoiceView[]>("GET", "/api/v1/invoices", { query: clean(query) }),
    placeholderData: keepPreviousData,
  });
}

export function useCreateInvoice() {
  const invalidate = useInvalidateBilling();
  return useMutation({ mutationFn: (body: CreateInvoiceInput) => call<InvoiceView>("POST", "/api/v1/invoices", { body }), onSuccess: invalidate });
}

export function useVoidInvoice() {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => call<InvoiceView>("POST", `/api/v1/invoices/${id}/void`, { body: { reason } }),
    onSuccess: invalidate,
  });
}

// ───────────── Payments ─────────────

export function usePayments(query: { q?: string; from?: string; to?: string; page: number; pageSize: number }) {
  return useQuery({
    queryKey: ["billing", "payments", query],
    queryFn: () => send<PaymentView[]>("GET", "/api/v1/payments", { query: clean(query) }),
    placeholderData: keepPreviousData,
  });
}

export function useReceivePayment() {
  const invalidate = useInvalidateBilling();
  return useMutation({ mutationFn: (body: CreatePaymentInput) => call<PaymentView>("POST", "/api/v1/payments", { body }), onSuccess: invalidate });
}

export function useAllocate() {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: ({ paymentId, invoiceId, amount }: { paymentId: string; invoiceId: string; amount: string }) =>
      call<PaymentView>("POST", `/api/v1/payments/${paymentId}/allocations`, { body: { invoiceId, amount } }),
    onSuccess: invalidate,
  });
}

export function useReversePayment() {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => call<PaymentView>("POST", `/api/v1/payments/${id}/reverse`, { body: { reason } }),
    onSuccess: invalidate,
  });
}

export function useRefund() {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: ({ id, amount, reason }: { id: string; amount: string; reason: string }) => call<PaymentView>("POST", `/api/v1/payments/${id}/refunds`, { body: { amount, reason } }),
    onSuccess: invalidate,
  });
}

export function useReceipt(paymentId: string) {
  return useQuery({ queryKey: ["billing", "receipt", paymentId], queryFn: () => call<ReceiptPrintView>("GET", `/api/v1/payments/${paymentId}/receipt`), retry: false });
}

export const markReceiptPrinted = (paymentId: string) => call<{ printCount: number; duplicate: boolean }>("POST", `/api/v1/payments/${paymentId}/receipt/print`);

// ───────────── Expenses, ledger ─────────────

export function useExpenses(query: { categoryId?: string; from?: string; to?: string; page: number; pageSize: number }, enabled = true) {
  return useQuery({
    queryKey: ["billing", "expenses", query],
    queryFn: () => send<ExpenseView[]>("GET", "/api/v1/expenses", { query: clean(query) }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreateExpense() {
  const invalidate = useInvalidateBilling();
  return useMutation({ mutationFn: (body: ExpenseInput) => call<ExpenseView>("POST", "/api/v1/expenses", { body }), onSuccess: invalidate });
}

export function useReverseExpense() {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => call<ExpenseView>("POST", `/api/v1/expenses/${id}/reverse`, { body: { reason } }),
    onSuccess: invalidate,
  });
}

export function useLedger(query: { kind?: string; from?: string; to?: string; page: number; pageSize: number }, enabled = true) {
  return useQuery({
    queryKey: ["billing", "ledger", query],
    queryFn: () => send<LedgerRow[]>("GET", "/api/v1/billing/ledger", { query: clean(query) }),
    placeholderData: keepPreviousData,
    enabled,
  });
}
