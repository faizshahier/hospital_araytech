-- One written reason now covers every prescribing warning (allergy or drug interaction).
ALTER TABLE "prescriptions" RENAME COLUMN "allergy_override_reason_enc" TO "safety_override_reason_enc";
