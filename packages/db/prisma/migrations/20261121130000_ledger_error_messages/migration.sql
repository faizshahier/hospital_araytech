-- Use the default RAISE EXCEPTION code (P0001) so the readable message reaches the application.
-- (SQLSTATE 23001 restrict_violation is reported by Prisma as a generic foreign-key error.)

CREATE OR REPLACE FUNCTION "financial_transactions_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'financial_transactions is append-only: % is not allowed. Write a reversing entry instead.', TG_OP;
END;
$$;

CREATE OR REPLACE FUNCTION "payments_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payments cannot be deleted; use a reversal or refund';
  END IF;
  IF NEW."amount" <> OLD."amount" OR NEW."patient_id" <> OLD."patient_id" OR NEW."clinic_id" <> OLD."clinic_id"
     OR NEW."received_at" <> OLD."received_at" OR NEW."payment_method_id" <> OLD."payment_method_id" THEN
    RAISE EXCEPTION 'completed payments are immutable; use a reversal or refund';
  END IF;
  RETURN NEW;
END;
$$;
