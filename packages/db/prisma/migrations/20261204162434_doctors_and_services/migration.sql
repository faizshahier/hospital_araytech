-- AlterTable
ALTER TABLE "appointment_requests" ADD COLUMN     "doctor_id" UUID,
ADD COLUMN     "service_id" UUID;

-- AlterTable
ALTER TABLE "doctors" ADD COLUMN     "address" TEXT,
ADD COLUMN     "bio" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "experience_years" SMALLINT,
ADD COLUMN     "online_booking" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "photo_media_id" UUID,
ADD COLUMN     "qualifications" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "show_on_website" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3),
ADD COLUMN     "description" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "duration_minutes" SMALLINT;

-- CreateTable
CREATE TABLE "doctor_services" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "price" DECIMAL(14,2),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "doctor_services_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "doctor_services_clinic_id_idx" ON "doctor_services"("clinic_id");

-- CreateIndex
CREATE INDEX "doctor_services_service_id_idx" ON "doctor_services"("service_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_services_doctor_id_service_id_key" ON "doctor_services"("doctor_id", "service_id");

-- CreateIndex
CREATE INDEX "appointment_requests_doctor_id_idx" ON "appointment_requests"("doctor_id");

-- CreateIndex
CREATE INDEX "appointment_requests_service_id_idx" ON "appointment_requests"("service_id");

-- CreateIndex
CREATE INDEX "doctors_photo_media_id_idx" ON "doctors"("photo_media_id");

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_photo_media_id_fkey" FOREIGN KEY ("photo_media_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_services" ADD CONSTRAINT "doctor_services_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_services" ADD CONSTRAINT "doctor_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Website slugs for doctors (unique among non-deleted rows per clinic) ─────────────
WITH base AS (
  SELECT id, clinic_id,
         COALESCE(NULLIF(trim(both '-' from lower(regexp_replace(name_latin, '[^A-Za-z0-9]+', '-', 'g'))), ''), 'doctor') AS s
  FROM "doctors" WHERE "deleted_at" IS NULL AND "slug" IS NULL
), numbered AS (
  SELECT id, s, ROW_NUMBER() OVER (PARTITION BY clinic_id, s ORDER BY id) AS n FROM base
)
UPDATE "doctors" d SET "slug" = CASE WHEN n.n = 1 THEN n.s ELSE n.s || '-' || n.n END
FROM numbered n WHERE d.id = n.id;

CREATE UNIQUE INDEX "doctors_clinic_slug_active_key" ON "doctors" ("clinic_id", "slug") WHERE "deleted_at" IS NULL;

-- ───────────── New permissions, granted to every Super Admin role ─────────────
INSERT INTO "permissions" ("id", "key", "group", "updated_at")
VALUES (gen_random_uuid(), 'doctors.manage', 'doctors', CURRENT_TIMESTAMP),
       (gen_random_uuid(), 'services.manage', 'services', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."key" = 'super_admin' AND p."key" IN ('doctors.manage', 'services.manage')
ON CONFLICT DO NOTHING;
