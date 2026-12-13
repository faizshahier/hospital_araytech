-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- No two active appointments of the same doctor may overlap in time (safety net under the API's checks).
-- Cancelled, no-show and soft-deleted appointments do not block the slot.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist (
    "doctor_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" NOT IN ('cancelled', 'no_show') AND "deleted_at" IS NULL);

-- Time-off periods are valid ranges.
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_preferred_time_valid"
  CHECK ("preferred_time" IS NULL OR "preferred_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
