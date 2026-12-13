/**
 * Error codes returned by the API. `message` in the response is always a translation key
 * (`errors.<group>.<name>`), resolved by the web app in the user's language.
 */
export const ERROR_CODES = {
  VALIDATION_FAILED: "errors.validation_failed",
  UNAUTHENTICATED: "errors.auth.unauthenticated",
  INVALID_CREDENTIALS: "errors.auth.invalid_credentials",
  ACCOUNT_LOCKED: "errors.auth.account_locked",
  ACCOUNT_DISABLED: "errors.auth.account_disabled",
  SESSION_EXPIRED: "errors.auth.session_expired",
  REFRESH_REUSED: "errors.auth.refresh_reused",
  WRONG_PASSWORD: "errors.auth.wrong_password",
  FORBIDDEN: "errors.forbidden",
  NOT_FOUND: "errors.not_found",
  CONFLICT: "errors.conflict",
  RATE_LIMITED: "errors.rate_limited",
  TOO_FAST: "errors.too_fast",
  APPOINTMENT_CONFLICT: "errors.appointments.conflict",
  OUTSIDE_SCHEDULE: "errors.appointments.outside_schedule",
  DOCTOR_TIME_OFF: "errors.appointments.time_off",
  APPOINTMENT_IN_PAST: "errors.appointments.in_past",
  INVALID_TRANSITION: "errors.appointments.invalid_transition",
  REQUEST_ALREADY_HANDLED: "errors.appointments.request_handled",
  SLOT_TAKEN: "errors.appointments.slot_taken",
  SLUG_TAKEN: "errors.doctors.slug_taken",
  USER_ALREADY_LINKED: "errors.doctors.user_linked",
  PRINT_NAME_REQUIRED: "errors.medical.print_name_required",
  NOT_YOUR_PATIENT: "errors.medical.not_your_patient",
  ALLOCATION_TOO_LARGE: "errors.billing.allocation_too_large",
  CREDIT_TOO_SMALL: "errors.billing.credit_too_small",
  INVOICE_VOID: "errors.billing.invoice_void",
  PAYMENT_REVERSED: "errors.billing.payment_reversed",
  PAYMENT_HAS_REFUNDS: "errors.billing.payment_has_refunds",
  EXPENSE_REVERSED: "errors.billing.expense_reversed",
  PDF_UNAVAILABLE: "errors.reports.pdf_unavailable",
  PDF_FAILED: "errors.reports.pdf_failed",
  INTERNAL: "errors.internal",
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;
