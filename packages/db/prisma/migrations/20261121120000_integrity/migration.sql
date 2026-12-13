-- Integrity rules that Prisma's schema language cannot express (master prompt B2/B3).

-- ───────────── Partial unique indexes on soft-deleted tables (unique among rows WHERE deleted_at IS NULL) ─────────────
CREATE UNIQUE INDEX "users_email_active_key" ON "users" ("email") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "patients_clinic_code_active_key" ON "patients" ("clinic_id", "patient_code") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "pages_clinic_slug_active_key" ON "pages" ("clinic_id", "slug") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "page_sections_page_key_active_key" ON "page_sections" ("page_id", "key") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "services_public_clinic_slug_active_key" ON "services_public" ("clinic_id", "slug") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "credentials_clinic_kind_code_active_key" ON "credentials" ("clinic_id", "kind", "code") WHERE "deleted_at" IS NULL;

-- ───────────── Value checks ─────────────
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "clinic_expenses" ADD CONSTRAINT "clinic_expenses_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_amounts_valid"
  CHECK ("subtotal" >= 0 AND "discount" >= 0 AND "discount" <= "subtotal" AND "total" = "subtotal" - "discount");
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_amount_valid"
  CHECK ("quantity" > 0 AND "unit_price" >= 0 AND "amount" = "quantity" * "unit_price");
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_time_valid" CHECK ("ends_at" > "starts_at");
ALTER TABLE "doctor_time_off" ADD CONSTRAINT "doctor_time_off_time_valid" CHECK ("ends_at" > "starts_at");
ALTER TABLE "doctor_weekly_schedules" ADD CONSTRAINT "doctor_weekly_schedules_valid"
  CHECK ("weekday" BETWEEN 0 AND 6 AND "start_minute" >= 0 AND "end_minute" <= 1440
         AND "start_minute" < "end_minute" AND "slot_minutes" > 0);
ALTER TABLE "patients" ADD CONSTRAINT "patients_age_valid"
  CHECK ("estimated_age_years" IS NULL OR "estimated_age_years" BETWEEN 0 AND 150);

-- ───────────── Append-only ledger ─────────────
CREATE FUNCTION "financial_transactions_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'financial_transactions is append-only: % is not allowed. Write a reversing entry instead.', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "financial_transactions_no_update"
  BEFORE UPDATE OR DELETE ON "financial_transactions"
  FOR EACH ROW EXECUTE FUNCTION "financial_transactions_append_only"();

-- A completed payment's money fields never change (status may move to 'reversed' when a reversing payment is made).
CREATE FUNCTION "payments_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payments cannot be deleted; use a reversal or refund' USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW."amount" <> OLD."amount" OR NEW."patient_id" <> OLD."patient_id" OR NEW."clinic_id" <> OLD."clinic_id"
     OR NEW."received_at" <> OLD."received_at" OR NEW."payment_method_id" <> OLD."payment_method_id" THEN
    RAISE EXCEPTION 'completed payments are immutable; use a reversal or refund' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "payments_no_change"
  BEFORE UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION "payments_immutable"();

-- ───────────── Views ─────────────
-- Patient balance = what was invoiced (non-void) minus what was allocated from payments. Never stored.
CREATE VIEW "v_patient_balances" AS
SELECT
  p."clinic_id",
  p."id" AS "patient_id",
  COALESCE(inv."total_invoiced", 0)::numeric(14, 2) AS "total_invoiced",
  COALESCE(alloc."total_paid", 0)::numeric(14, 2) AS "total_paid",
  (COALESCE(inv."total_invoiced", 0) - COALESCE(alloc."total_paid", 0))::numeric(14, 2) AS "balance"
FROM "patients" p
LEFT JOIN (
  SELECT i."patient_id", SUM(i."total") AS "total_invoiced"
  FROM "invoices" i
  WHERE i."status" <> 'void' AND i."status" <> 'draft'
  GROUP BY i."patient_id"
) inv ON inv."patient_id" = p."id"
LEFT JOIN (
  SELECT i."patient_id", SUM(pa."amount") AS "total_paid"
  FROM "payment_allocations" pa
  JOIN "invoices" i ON i."id" = pa."invoice_id"
  JOIN "payments" pm ON pm."id" = pa."payment_id"
  WHERE i."status" <> 'void' AND pm."status" = 'completed'
  GROUP BY i."patient_id"
) alloc ON alloc."patient_id" = p."id"
WHERE p."deleted_at" IS NULL;

-- Outstanding amount per invoice.
CREATE VIEW "v_invoice_balances" AS
SELECT
  i."clinic_id",
  i."id" AS "invoice_id",
  i."patient_id",
  i."total",
  COALESCE(SUM(pa."amount") FILTER (WHERE pm."status" = 'completed'), 0)::numeric(14, 2) AS "paid",
  (i."total" - COALESCE(SUM(pa."amount") FILTER (WHERE pm."status" = 'completed'), 0))::numeric(14, 2) AS "balance_due"
FROM "invoices" i
LEFT JOIN "payment_allocations" pa ON pa."invoice_id" = i."id"
LEFT JOIN "payments" pm ON pm."id" = pa."payment_id"
WHERE i."status" <> 'void'
GROUP BY i."clinic_id", i."id", i."patient_id", i."total";

-- Daily money totals per clinic, by calendar day in the clinic's time zone, from the ledger.
CREATE VIEW "v_daily_totals" AS
SELECT
  ft."clinic_id",
  (ft."occurred_at" AT TIME ZONE c."time_zone")::date AS "day",
  COALESCE(SUM(ft."amount") FILTER (WHERE ft."kind" = 'payment'), 0)::numeric(14, 2) AS "payments_in",
  COALESCE(SUM(ft."amount") FILTER (WHERE ft."kind" = 'payment_reversal'), 0)::numeric(14, 2) AS "payment_reversals",
  COALESCE(SUM(ft."amount") FILTER (WHERE ft."kind" = 'refund'), 0)::numeric(14, 2) AS "refunds_out",
  COALESCE(SUM(ft."amount") FILTER (WHERE ft."kind" = 'expense'), 0)::numeric(14, 2) AS "expenses_out",
  COALESCE(SUM(ft."amount") FILTER (WHERE ft."kind" = 'expense_reversal'), 0)::numeric(14, 2) AS "expense_reversals",
  (COALESCE(SUM(ft."amount") FILTER (WHERE ft."direction" = 'in'), 0)
   - COALESCE(SUM(ft."amount") FILTER (WHERE ft."direction" = 'out'), 0))::numeric(14, 2) AS "net"
FROM "financial_transactions" ft
JOIN "clinics" c ON c."id" = ft."clinic_id"
GROUP BY ft."clinic_id", (ft."occurred_at" AT TIME ZONE c."time_zone")::date;
