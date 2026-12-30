import type { OpenAPIObject } from "@nestjs/swagger";

/** Summaries for operations whose handler has no @ApiOperation (kept here so the controllers stay short). */
const SUMMARIES: Record<string, string> = {
  "POST /api/v1/users": "Create a staff user with roles and optional extra permissions.",
  "GET /api/v1/users/{id}": "One staff user with roles, extra permissions and lock state.",
  "PATCH /api/v1/users/{id}": "Change a user's name, language, roles, permissions or active state.",
  "GET /api/v1/roles": "All roles of the clinic with their permissions and user counts.",
  "POST /api/v1/roles": "Create a role (a bundle of permissions).",
  "PATCH /api/v1/roles/{id}": "Rename a role or change its permissions.",
  "DELETE /api/v1/roles/{id}": "Delete a custom role that no user holds (built-in roles cannot be deleted).",
  "PATCH /api/v1/cms/sections/{id}": "Edit a page section's draft (texts per language, image, visibility).",
  "POST /api/v1/cms/pages/{pageId}/sections/reorder": "Reorder the sections of a page (draft).",
  "PATCH /api/v1/cms/pages/{pageId}/seo": "Edit a page's SEO title, description and share image per language (draft).",
  "POST /api/v1/cms/services": "Add a public service (draft).",
  "PATCH /api/v1/cms/services/{id}": "Edit a public service (draft).",
  "DELETE /api/v1/cms/services/{id}": "Remove a public service (soft delete, takes effect on publish).",
  "POST /api/v1/cms/services/reorder": "Reorder the public services (draft).",
  "POST /api/v1/cms/faqs": "Add a FAQ (draft).",
  "PATCH /api/v1/cms/faqs/{id}": "Edit a FAQ (draft).",
  "DELETE /api/v1/cms/faqs/{id}": "Remove a FAQ (soft delete, takes effect on publish).",
  "POST /api/v1/cms/faqs/reorder": "Reorder the FAQs (draft).",
  "POST /api/v1/cms/credentials": "Add a credential or membership (draft).",
  "PATCH /api/v1/cms/credentials/{id}": "Edit a credential or membership (draft).",
  "DELETE /api/v1/cms/credentials/{id}": "Remove a credential (soft delete, takes effect on publish).",
  "POST /api/v1/cms/credentials/reorder": "Reorder the credentials (draft).",
  "GET /api/v1/cms/media": "The media library (WebP variants, alt text per language).",
  "PATCH /api/v1/cms/media/{id}": "Change an image's alt text or crop.",
  "DELETE /api/v1/cms/media/{id}": "Delete an image that is not used anywhere.",
  "GET /api/v1/cms/revisions": "Published versions of the website, newest first (restore with POST /cms/restore).",
  "GET /api/v1/patients/{id}": "Patient profile with contacts, allergies, counts and (with payments.read) balance.",
  "PATCH /api/v1/patients/{id}": "Change patient details (national ID is stored encrypted).",
  "POST /api/v1/patients/{id}/contacts": "Add a contact person (e.g. emergency contact).",
  "DELETE /api/v1/patients/{id}/contacts/{contactId}": "Remove a contact person.",
  "POST /api/v1/patients/{id}/allergies": "Record an allergy (shown as a warning on the profile and visit).",
  "DELETE /api/v1/patients/{id}/allergies/{allergyId}": "Remove an allergy.",
  "GET /api/v1/patients/{id}/visits": "The patient's visits (newest first).",
  "GET /api/v1/patients/{id}/documents": "The patient's private documents (open with GET …/documents/{documentId}/url).",
  "DELETE /api/v1/patients/{id}/documents/{documentId}": "Delete a patient document.",
  "GET /api/v1/appointments/{id}": "One appointment with its status history.",
  "PATCH /api/v1/appointments/{id}/reschedule": "Move an appointment (same conflict, schedule and time-off checks as booking).",
  "GET /api/v1/doctors": "Active doctors with their weekly schedule.",
  "GET /api/v1/doctors/{id}/time-off": "A doctor's upcoming time off.",
  "POST /api/v1/doctors/{id}/time-off": "Add time off; returns how many booked appointments fall inside it.",
  "DELETE /api/v1/doctors/{id}/time-off/{timeOffId}": "Remove time off.",
  "POST /api/v1/appointment-requests/{id}/reject": "Reject a website booking request with a reason.",
  "POST /api/v1/medicines": "Add a medicine to the catalog (stored in capitals, as printed).",
  "PATCH /api/v1/medicines/{id}": "Change or hide a catalog medicine.",
  "PATCH /api/v1/visits/{id}": "Set the referring doctor of a visit.",
  "POST /api/v1/patients/{id}/medical-notes": "Add a private medical note (encrypted at rest).",
  "PATCH /api/v1/medical-records/{id}": "Edit a clinical record (diagnoses and treatments are replaced; the previous version is kept).",
  "DELETE /api/v1/medical-records/{id}": "Soft-delete a clinical record (it stays in the change history).",
  "PATCH /api/v1/prescriptions/{id}": "Edit a prescription (lines are replaced; the previous version is kept). A line matching a recorded allergy or a known interaction needs safetyOverrideReason.",
  "POST /api/v1/billing/services": "Add a service to the price list.",
  "GET /api/v1/billing/payment-methods": "Active payment methods (cash, card, …).",
  "GET /api/v1/invoices": "Invoices with paid and balance-due amounts; filter by patient, status, dates, search.",
  "GET /api/v1/invoices/{id}": "One invoice with lines and the payments applied to it.",
  "GET /api/v1/payments": "Payments with allocations, refunds and unused credit; filter by patient, dates, search.",
  "GET /api/v1/payments/{id}": "One payment with allocations, refunds and unused credit.",
  "GET /api/v1/expenses": "Expenses, newest first; filter by category and dates.",
  "GET /api/v1/expenses/categories": "Expense categories.",
  "GET /api/v1/reports/exports": "Your report exports (everyone's with audit.read).",
  "GET /api/v1/reports/exports/{id}": "Status of one export (queued, running, completed, failed).",
};

const TAGS: { name: string; description: string }[] = [
  { name: "auth", description: "Sign-in with httpOnly cookies, refresh rotation with reuse detection, lockout, password change." },
  { name: "users", description: "Staff accounts (users.manage)." },
  { name: "roles", description: "Roles as permission bundles (roles.manage)." },
  { name: "public", description: "The public website: published content, private-media proxy, rate-limited booking requests." },
  { name: "cms", description: "Website content: drafts, publish with revalidation, revisions, media library (cms.edit)." },
  { name: "patients", description: "Patient register, profile, contacts, allergies, private documents." },
  { name: "appointments", description: "Calendar, booking with double-booking protection, status flow, website requests." },
  { name: "doctors", description: "Doctors, weekly schedules, time off, free slots." },
  { name: "medical", description: "Visits, vitals, clinical records, prescriptions, medicine catalog. Doctor-only by default; views are audited." },
  { name: "billing", description: "Price list, invoices, payments with allocation and credit, refunds, reversals, expenses, ledger, receipts." },
  { name: "reports", description: "Dashboard, reports, background PDF/Excel exports." },
  { name: "notifications", description: "In-app staff notifications." },
  { name: "settings", description: "Clinic profile, printed letterhead, number prefixes (settings.manage)." },
  { name: "audit", description: "Audit trail and activity log (audit.read)." },
  { name: "health", description: "Liveness and readiness for monitoring." },
];

const ERROR_RESPONSES = {
  "400": "Validation failed — error.details lists { path, message } per field (message is a translation key).",
  "401": "Not signed in or session expired.",
  "403": "Signed in, but a required permission is missing.",
  "429": "Too many requests — slow down.",
};

/**
 * Finishes the generated document: missing summaries, tag descriptions, the error envelope, which permission each
 * operation needs (from @RequirePermissions / @RequireAnyPermission), and cookie auth on every non-public route.
 */
export function finishOpenApi(doc: OpenAPIObject): OpenAPIObject {
  doc.tags = TAGS;
  doc.components = doc.components ?? {};
  doc.components.schemas = {
    ...(doc.components.schemas ?? {}),
    ApiError: {
      type: "object",
      required: ["success", "error"],
      properties: {
        success: { type: "boolean", enum: [false] },
        error: {
          type: "object",
          required: ["code", "message"],
          properties: {
            code: { type: "string", example: "VALIDATION_FAILED" },
            message: { type: "string", description: "Translation key, e.g. errors.validation_failed", example: "errors.validation_failed" },
            details: { description: "For validation errors: [{ path, message }]" },
          },
        },
      },
    },
  };
  for (const [path, ops] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(ops as Record<string, Record<string, unknown>>)) {
      if (!op || typeof op !== "object" || !("responses" in op)) continue;
      const key = `${method.toUpperCase()} ${path}`;
      if (!op.summary && SUMMARIES[key]) op.summary = SUMMARIES[key];
      const isPublic = op["x-public"] === true;
      const perms = op["x-permissions"] as { all?: string[]; any?: string[] } | undefined;
      if (perms) {
        const text = perms.all ? `Requires: ${perms.all.join(", ")}.` : `Requires one of: ${perms.any?.join(", ")}.`;
        op.description = op.description ? `${String(op.description)}\n\n${text}` : text;
      }
      if (!isPublic) op.security = [{ cookie: [] }, { bearer: [] }];
      const responses = op.responses as Record<string, unknown>;
      for (const [code, description] of Object.entries(ERROR_RESPONSES)) {
        if (isPublic && (code === "401" || code === "403")) continue;
        responses[code] ??= { description, content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } } };
      }
    }
  }
  return doc;
}
