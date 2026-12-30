-- Why a medicine that matches a recorded allergy was prescribed anyway (encrypted).
ALTER TABLE "prescriptions" ADD COLUMN "allergy_override_reason_enc" TEXT;

-- What a clinical entry said before each edit or removal.
CREATE TABLE "medical_revisions" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "snapshot_enc" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "medical_revisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "medical_revisions_clinic_id_patient_id_created_at_idx" ON "medical_revisions"("clinic_id", "patient_id", "created_at");
CREATE INDEX "medical_revisions_patient_id_idx" ON "medical_revisions"("patient_id");
CREATE INDEX "medical_revisions_entity_id_created_at_idx" ON "medical_revisions"("entity_id", "created_at");

ALTER TABLE "medical_revisions" ADD CONSTRAINT "medical_revisions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "medical_revisions" ADD CONSTRAINT "medical_revisions_action_valid" CHECK ("action" IN ('update', 'delete'));

-- History cannot be rewritten.
CREATE FUNCTION "medical_revisions_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'medical_revisions is append-only: % is not allowed.', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "medical_revisions_no_change"
  BEFORE UPDATE OR DELETE ON "medical_revisions"
  FOR EACH ROW EXECUTE FUNCTION "medical_revisions_append_only"();
