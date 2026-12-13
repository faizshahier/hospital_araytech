-- Patient registration: Latin name becomes optional (a Dari/Pashto name is enough), plus father's name,
-- department (a doctor specialty) and the patient's doctor.
ALTER TABLE "patients" ADD COLUMN     "doctor_id" UUID,
ADD COLUMN     "father_name" TEXT,
ADD COLUMN     "specialty_id" UUID,
ALTER COLUMN "name_latin" DROP NOT NULL;

-- Every patient still needs a name in one of the scripts.
ALTER TABLE "patients" ADD CONSTRAINT "patients_name_present"
  CHECK (COALESCE(btrim("name_latin"), '') <> '' OR COALESCE(btrim("name_local"), '') <> '');

CREATE INDEX "patients_specialty_id_idx" ON "patients"("specialty_id");
CREATE INDEX "patients_doctor_id_idx" ON "patients"("doctor_id");

ALTER TABLE "patients" ADD CONSTRAINT "patients_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "patients" ADD CONSTRAINT "patients_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Doctors see only their own patients ─────────────
INSERT INTO "permissions" ("id", "key", "group", "updated_at")
VALUES (gen_random_uuid(), 'patients.read_own', 'patients', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- Super Admin gets every key.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."key" = 'super_admin' AND p."key" = 'patients.read_own'
ON CONFLICT DO NOTHING;

-- The Doctor role moves from "all patients" to "own patients" (administrators can change it back in Users → Roles).
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."key" = 'doctor' AND p."key" = 'patients.read_own'
ON CONFLICT DO NOTHING;

DELETE FROM "role_permissions" rp
USING "roles" r, "permissions" p
WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id" AND r."key" = 'doctor' AND p."key" = 'patients.read';
