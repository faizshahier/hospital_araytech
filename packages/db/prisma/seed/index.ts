/**
 * Development seed (master prompt B4). Run on an empty database: `pnpm db:seed`.
 * All patients and money are FAKE, generated from a fixed faker seed. Nothing comes from real patient documents.
 */
import path from "node:path";
import { faker } from "@faker-js/faker";
import argon2 from "argon2";
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  SYSTEM_ROLES,
  amountInWordsEn,
  fromZonedWallTime,
  gregorianToJalali,
  permissionGroup,
  toZonedWallTime,
  type SystemRoleKey,
} from "@dockter/shared";
import { createPrismaClient } from "../../src/client";
import { FieldCrypto, loadFieldCryptoKeys } from "../../src/crypto";
import { nextDocumentNumber } from "../../src/sequences";
import { Prisma, type PrismaClient } from "../../src/generated/prisma/client";
import { ensureFaqs } from "./faqs";
import { loadLegacyContent, seedLegacyContent } from "./legacy-content";

try {
  process.loadEnvFile(path.resolve(__dirname, "../../../../.env"));
} catch {
  /* env provided by the shell */
}

const CLINIC_SLUG = "dockter-clinic";
const D = (v: string | number) => new Prisma.Decimal(v);

faker.seed(2026);

// Common Afghan given and family names, combined at random — the resulting people are fictional.
const GIVEN_MALE: [string, string][] = [
  ["Ahmad", "احمد"],
  ["Mohammad", "محمد"],
  ["Abdul Rahman", "عبدالرحمن"],
  ["Farid", "فرید"],
  ["Nasir", "ناصر"],
  ["Hamid", "حمید"],
  ["Jawad", "جواد"],
  ["Sami", "سمیع"],
  ["Rahim", "رحیم"],
  ["Bilal", "بلال"],
  ["Omid", "امید"],
  ["Zubair", "زبیر"],
];
const GIVEN_FEMALE: [string, string][] = [
  ["Fatima", "فاطمه"],
  ["Mariam", "مریم"],
  ["Zahra", "زهرا"],
  ["Shabnam", "شبنم"],
  ["Lina", "لینا"],
  ["Nargis", "نرگس"],
  ["Parwana", "پروانه"],
  ["Sodaba", "سودابه"],
  ["Hasina", "حسینه"],
  ["Laila", "لیلا"],
];
const FAMILY: [string, string][] = [
  ["Ahmadzai", "احمدزی"],
  ["Hakimi", "حکیمی"],
  ["Karimi", "کریمی"],
  ["Noori", "نوری"],
  ["Rahimi", "رحیمی"],
  ["Sadat", "سادات"],
  ["Stanikzai", "ستانکزی"],
  ["Wardak", "وردک"],
  ["Yousufzai", "یوسفزی"],
  ["Haidari", "حیدری"],
  ["Mohammadi", "محمدی"],
  ["Safi", "صافی"],
];

const SERVICES = [
  { code: "OPD", name: "OPD Consultation", fa: "معاینه سرپایی", ps: "سرپايي معاینه", price: "500.00", category: "consultation" },
  { code: "FUP", name: "Follow-up Consultation", fa: "معاینه پیگیری", ps: "تعقیبي معاینه", price: "300.00", category: "consultation" },
  { code: "IMGREV", name: "MRI/CT Film Review", fa: "بررسی فلم MRI/CT", ps: "د MRI/CT فلم کتنه", price: "400.00", category: "consultation" },
  { code: "DRESS", name: "Wound Dressing", fa: "پانسمان زخم", ps: "د ټپ پانسمان", price: "250.00", category: "procedure" },
  { code: "SUTREM", name: "Suture Removal", fa: "کشیدن بخیه", ps: "د ګنډلو ایستل", price: "300.00", category: "procedure" },
  { code: "LP", name: "Lumbar Puncture", fa: "پونکسیون کمری", ps: "ملا پنکچر", price: "3000.00", category: "procedure" },
  { code: "NBLOCK", name: "Nerve Block Injection", fa: "تزریق بلاک عصبی", ps: "د عصبي بلاک زرق", price: "2500.00", category: "procedure" },
];

const MEDICINES: { form: Prisma.MedicineCreateManyInput["dosageForm"]; name: string; strength?: string; generic?: string }[] = [
  { form: "TAB", name: "PANADOL", strength: "500MG", generic: "Paracetamol" },
  { form: "TAB", name: "BRUFEN", strength: "400MG", generic: "Ibuprofen" },
  { form: "TAB", name: "DICLOFENAC", strength: "50MG", generic: "Diclofenac sodium" },
  { form: "CAP", name: "PREGABALIN", strength: "75MG", generic: "Pregabalin" },
  { form: "CAP", name: "GABAPENTIN", strength: "300MG", generic: "Gabapentin" },
  { form: "TAB", name: "METHYLCOBALAMIN", strength: "500MCG", generic: "Vitamin B12" },
  { form: "TAB", name: "TIZANIDINE", strength: "2MG", generic: "Tizanidine" },
  { form: "TAB", name: "OMEPRAZOLE", strength: "20MG", generic: "Omeprazole" },
  { form: "CAP", name: "OMEPRAZOLE", strength: "20MG", generic: "Omeprazole" },
  { form: "TAB", name: "LEVETIRACETAM", strength: "500MG", generic: "Levetiracetam" },
  { form: "TAB", name: "DEXAMETHASONE", strength: "4MG", generic: "Dexamethasone" },
  { form: "INJ", name: "DEXAMETHASONE", strength: "8MG", generic: "Dexamethasone" },
  { form: "INJ", name: "CEFTRIAXONE", strength: "1G", generic: "Ceftriaxone" },
  { form: "INJ", name: "TRAMADOL", strength: "100MG", generic: "Tramadol" },
  { form: "SYP", name: "LACTULOSE", strength: "3.35G/5ML", generic: "Lactulose" },
  { form: "GEL", name: "DICLOFENAC", strength: "1%", generic: "Diclofenac" },
];

async function seedAccessControl(prisma: PrismaClient, clinicId: string) {
  await prisma.permission.createMany({
    data: ALL_PERMISSIONS.map((key) => ({ key, group: permissionGroup(key) })),
    skipDuplicates: true,
  });
  const permissions = await prisma.permission.findMany();
  const permId = new Map(permissions.map((p) => [p.key, p.id]));

  const names: Record<SystemRoleKey, string> = {
    super_admin: "Super Admin",
    doctor: "Doctor",
    receptionist: "Receptionist",
    accountant: "Accountant",
  };
  const roles = {} as Record<SystemRoleKey, string>;
  for (const key of Object.values(SYSTEM_ROLES)) {
    const role = await prisma.role.create({
      data: {
        clinicId,
        key,
        name: names[key],
        isSystem: true,
        permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((k) => ({ permissionId: permId.get(k)! })) },
      },
    });
    roles[key] = role.id;
  }
  return roles;
}

async function seedUsers(prisma: PrismaClient, clinicId: string, roles: Record<SystemRoleKey, string>) {
  const password = process.env.SEED_USER_PASSWORD;
  if (!password) throw new Error("SEED_USER_PASSWORD is not set (see .env.example)");
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const accounts: { email: string; fullName: string; role: SystemRoleKey; locale: "fa" | "ps" | "en" }[] = PRODUCTION
    ? [
        // Production: only the administrator (and, if given, the doctor's own login). Other staff are added in Users.
        { email: requireEnv("SEED_ADMIN_EMAIL"), fullName: "Clinic Administrator", role: "super_admin", locale: "fa" },
        ...(process.env.SEED_DOCTOR_EMAIL ? [{ email: process.env.SEED_DOCTOR_EMAIL, fullName: "Clinic Doctor", role: "doctor" as const, locale: "fa" as const }] : []),
      ]
    : [
        { email: "admin@dockter.local", fullName: "Clinic Administrator", role: "super_admin", locale: "en" },
        { email: "doctor@dockter.local", fullName: "Clinic Doctor", role: "doctor", locale: "fa" },
        { email: "reception@dockter.local", fullName: "Reception Desk", role: "receptionist", locale: "fa" },
        { email: "accountant@dockter.local", fullName: "Clinic Accountant", role: "accountant", locale: "ps" },
      ];
  const ids = {} as Partial<Record<SystemRoleKey, string>>;
  for (const a of accounts) {
    const user = await prisma.user.create({
      data: {
        clinicId,
        email: a.email,
        fullName: a.fullName,
        passwordHash,
        locale: a.locale,
        digitStyle: a.locale === "en" ? "latin" : "persian",
        passwordChangedAt: new Date(),
        roles: { create: { roleId: roles[a.role] } },
      },
    });
    ids[a.role] = user.id;
  }
  return ids;
}

/** SEED_MODE=production: the clinic, roles, administrator, catalogs and website content — no fake patients or money. */
const PRODUCTION = process.env.SEED_MODE === "production";

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} is required when SEED_MODE=production`);
  return v.toLowerCase();
}

function pick<T>(items: readonly T[]): T {
  return items[faker.number.int({ min: 0, max: items.length - 1 })]!;
}

function phone(): string {
  return `+937${faker.string.numeric(8)}`;
}

/** Phase 1 seeds joined Dari/Pashto addresses with a Latin comma; use the Arabic comma "،". Idempotent. */
async function fixRtlAddressComma(prisma: PrismaClient, clinicId: string) {
  const row = await prisma.siteSetting.findUnique({ where: { clinicId_key: { clinicId, key: "address" } } });
  if (!row) return;
  const fix = (v: unknown) => {
    const o = { ...(v as Record<string, string>) };
    for (const l of ["fa", "ps"]) if (typeof o[l] === "string") o[l] = o[l].replace(", ", "، ");
    return o;
  };
  await prisma.siteSetting.update({ where: { id: row.id }, data: { value: fix(row.value), published: fix(row.published) } });
}

async function main() {
  const prisma = createPrismaClient();
  const crypto = new FieldCrypto(loadFieldCryptoKeys());
  try {
    const existing = await prisma.clinic.findUnique({ where: { slug: CLINIC_SLUG } });
    if (existing) {
      // Content added in later phases is filled in on already-seeded databases (each step is idempotent).
      const faqs = await ensureFaqs(prisma, existing.id);
      await fixRtlAddressComma(prisma, existing.id);
      console.log(`Database is already seeded${faqs ? `; added ${faqs} FAQs` : ""}. To start over run: pnpm db:reset (drops all data).`);
      return;
    }
    const legacy = await loadLegacyContent();
    const en = legacy.strings.en;
    const fa = legacy.strings.fa;
    const ps = legacy.strings.ps;

    // ── Clinic, branch, settings, modules
    const clinic = await prisma.clinic.create({
      data: { name: en.doctor.hospital, slug: CLINIC_SLUG, timeZone: "Asia/Kabul", currency: "AFN", defaultLocale: "fa" },
    });
    const clinicId = clinic.id;
    const branch = await prisma.clinicBranch.create({
      data: {
        clinicId,
        name: "Main clinic",
        isMain: true,
        address: { en: `${en.doctor.hospital}, ${en.doctor.city}`, fa: `${fa.doctor.hospital}، ${fa.doctor.city}`, ps: `${ps.doctor.hospital}، ${ps.doctor.city}` },
        phone: `+${legacy.contact.phone.replace(/\D/g, "")}`,
      },
    });
    await prisma.clinicSettings.create({
      data: {
        clinicId,
        temperatureUnit: "F",
        letterhead: {
          doctorNameEn: en.doctor.name,
          doctorNameFa: fa.doctor.name,
          specialtyEn: en.doctor.title,
          specialtyFa: fa.doctor.title,
          logoMediaId: null,
          phones: [`+${legacy.contact.phone.replace(/\D/g, "")}`],
          address: `${en.doctor.hospital}, ${en.doctor.city}`,
          email: "",
          social: legacy.contact.facebook,
        },
      },
    });
    const built = new Set(["cms", "appointments", "medical", "billing", "reports"]);
    await prisma.clinicModule.createMany({
      data: (["cms", "appointments", "medical", "billing", "reports", "lab", "pharmacy", "inventory", "insurance", "patient_portal"] as const).map(
        (module) => ({ clinicId, module, enabled: built.has(module) }),
      ),
    });

    // ── Roles, permissions, users
    const roles = await seedAccessControl(prisma, clinicId);
    const users = await seedUsers(prisma, clinicId, roles);

    // ── Doctor and weekly schedule (Saturday–Thursday 09:00–13:00, 20-minute slots; Friday closed)
    const specialty = await prisma.specialty.create({
      data: { clinicId, key: "neurosurgery", name: { en: "Neurosurgery", fa: "جراحی مغز و اعصاب", ps: "د دماغ او عصابو جراحي" } },
    });
    const doctor = await prisma.doctor.create({
      data: {
        clinicId,
        userId: users.doctor,
        // Placeholder until the clinic enters its doctor's real name.
        nameLatin: "Clinic Doctor",
        nameLocal: { fa: "داکتر کلینیک", ps: "د کلینیک ډاکټر" },
        professionalTitle: { en: en.doctor.title, fa: fa.doctor.title, ps: ps.doctor.title },
        specialties: { create: { specialtyId: specialty.id, isPrimary: true } },
      },
    });
    const WORKDAYS = [6, 0, 1, 2, 3, 4];
    await prisma.doctorWeeklySchedule.createMany({
      data: WORKDAYS.map((weekday) => ({
        clinicId,
        branchId: branch.id,
        doctorId: doctor.id,
        weekday,
        startMinute: 9 * 60,
        endMinute: 13 * 60,
        slotMinutes: 20,
      })),
    });

    // ── Catalogs
    await prisma.service.createMany({
      data: SERVICES.map((s) => ({ clinicId, code: s.code, name: s.name, nameLocal: { fa: s.fa, ps: s.ps }, category: s.category, price: D(s.price) })),
    });
    const services = await prisma.service.findMany({ where: { clinicId } });
    const svc = new Map(services.map((s) => [s.code, s]));
    await prisma.medicine.createMany({
      data: MEDICINES.map((m) => ({ clinicId, dosageForm: m.form, name: m.name, strength: m.strength ?? null, genericName: m.generic ?? null })),
    });
    await prisma.paymentMethod.createMany({
      data: [
        { clinicId, key: "cash", printLabel: "CASH", name: { en: "Cash", fa: "نقد", ps: "نغدې" } },
        { clinicId, key: "card", printLabel: "CARD", name: { en: "Card", fa: "کارت", ps: "کارت" } },
        { clinicId, key: "bank_transfer", printLabel: "BANK TRANSFER", name: { en: "Bank transfer", fa: "انتقال بانکی", ps: "بانکي لېږد" } },
        { clinicId, key: "mobile_money", printLabel: "MOBILE MONEY", name: { en: "Mobile money", fa: "پول موبایلی", ps: "موبایلي پیسې" } },
      ],
    });
    const cash = (await prisma.paymentMethod.findFirstOrThrow({ where: { clinicId, key: "cash" } })).id;
    await prisma.expenseCategory.createMany({
      data: [
        { clinicId, key: "rent", name: { en: "Rent", fa: "کرایه", ps: "کرایه" } },
        { clinicId, key: "salaries", name: { en: "Salaries", fa: "معاشات", ps: "معاشونه" } },
        { clinicId, key: "supplies", name: { en: "Medical supplies", fa: "لوازم طبی", ps: "طبي توکي" } },
        { clinicId, key: "utilities", name: { en: "Utilities", fa: "برق و آب", ps: "برېښنا او اوبه" } },
      ],
    });
    const categories = await prisma.expenseCategory.findMany({ where: { clinicId } });

    // ── Website content from legacy/
    await seedLegacyContent(prisma, clinicId, legacy);
    await ensureFaqs(prisma, clinicId);

    // ── Notification template (in-app only; no SMS/WhatsApp provider)
    await prisma.notificationTemplate.create({
      data: {
        clinicId,
        key: "appointment_request.created",
        channel: "in_app",
        translations: {
          create: [
            { clinicId, locale: "en", body: "New website booking request {requestNo}" },
            { clinicId, locale: "fa", body: "درخواست نوبت جدید از ویبسایت {requestNo}" },
            { clinicId, locale: "ps", body: "د وېبپاڼې نوې د نوبت غوښتنه {requestNo}" },
          ],
        },
      },
    });

    if (PRODUCTION) {
      console.log(`Seeded clinic "${clinic.name}" for production: roles, administrator${users.doctor ? " and doctor" : ""}, catalogs, website content. No demo data.`);
      console.log("Sign in with SEED_ADMIN_EMAIL and SEED_USER_PASSWORD, then change the password at once.");
      return;
    }

    // ── Patients (fake)
    const patients: { id: string; nameLatin: string }[] = [];
    for (let i = 0; i < 30; i += 1) {
      const female = faker.datatype.boolean();
      const [givenLatin, givenLocal] = pick(female ? GIVEN_FEMALE : GIVEN_MALE);
      const [familyLatin, familyLocal] = pick(FAMILY);
      const [guardianLatin] = pick(GIVEN_MALE);
      const age = faker.number.int({ min: 4, max: 80 });
      const child = age < 16;
      const estimated = faker.number.int({ min: 1, max: 10 }) <= 3;
      const dob = faker.date.birthdate({ mode: "age", min: age, max: age });
      const married = female && age >= 22 && faker.datatype.boolean();
      const patientCode = await nextDocumentNumber(prisma, clinicId, "patient_code");
      const p = await prisma.patient.create({
        data: {
          clinicId,
          branchId: branch.id,
          patientCode,
          title: female ? (child ? "miss" : married ? "mrs" : "ms") : child ? "master" : "mr",
          nameLatin: `${givenLatin} ${familyLatin}`,
          nameLocal: `${givenLocal} ${familyLocal}`,
          guardianRelation: married ? "wife_of" : female ? "daughter_of" : "son_of",
          guardianNameLatin: `${guardianLatin} ${familyLatin}`,
          sex: female ? "female" : "male",
          dateOfBirth: estimated ? null : new Date(Date.UTC(dob.getFullYear(), dob.getMonth(), dob.getDate())),
          estimatedAgeYears: estimated ? age : null,
          ageIsEstimated: estimated,
          phone: phone(),
          ...crypto.nationalIdColumns(faker.datatype.boolean() ? faker.string.numeric(13) : null),
          preferredLocale: pick(["fa", "fa", "ps", "en"] as const),
          address: pick(["Kabul", "Kabul", "Kabul", "Logar", "Paktia", "Khost", "Parwan", "Nangarhar"]),
          createdById: users.receptionist,
          ...(faker.number.int({ min: 1, max: 6 }) === 1
            ? { allergies: { create: { clinicId, allergen: pick(["Penicillin", "Sulfa drugs", "NSAIDs"]), reaction: "Rash" } } }
            : {}),
        },
      });
      patients.push({ id: p.id, nameLatin: p.nameLatin ?? "" });
    }

    // ── Appointments across the last and next month, with visits, vitals, invoices and payments for past ones
    const now = new Date();
    const today = toZonedWallTime(now);
    let appointmentCount = 0;
    let paymentCount = 0;
    for (let offset = -30; offset <= 30; offset += 1) {
      const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
      if (!WORKDAYS.includes(day.getUTCDay())) continue;
      const slots = faker.helpers.arrayElements([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], { min: 1, max: 4 });
      for (const slot of slots.sort((a, b) => a - b)) {
        const startMinute = 9 * 60 + slot * 20;
        const startsAt = fromZonedWallTime({
          year: day.getUTCFullYear(),
          month: day.getUTCMonth() + 1,
          day: day.getUTCDate(),
          hour: Math.floor(startMinute / 60),
          minute: startMinute % 60,
        });
        const endsAt = new Date(startsAt.getTime() + 20 * 60000);
        const patient = pick(patients);
        const past = endsAt < now;
        const roll = faker.number.int({ min: 1, max: 100 });
        const status: Prisma.AppointmentCreateInput["status"] & string = past
          ? roll <= 72 ? "completed" : roll <= 86 ? "no_show" : "cancelled"
          : roll <= 55 ? "confirmed" : "scheduled";
        const appointment = await prisma.appointment.create({
          data: {
            clinicId,
            branchId: branch.id,
            patientId: patient.id,
            doctorId: doctor.id,
            startsAt,
            endsAt,
            status,
            source: pick(["reception", "phone", "website", "walk_in"] as const),
            cancelledReason: status === "cancelled" ? "Patient requested" : null,
            createdById: users.receptionist,
            statusHistory: {
              create: [
                { clinicId, fromStatus: null, toStatus: "scheduled", changedById: users.receptionist, changedAt: new Date(startsAt.getTime() - 3 * 86400000) },
                ...(status !== "scheduled"
                  ? [{ clinicId, fromStatus: "scheduled" as const, toStatus: status, changedById: users.receptionist, changedAt: past ? endsAt : now }]
                  : []),
              ],
            },
          },
        });
        appointmentCount += 1;
        if (status !== "completed") continue;

        // Visit + vitals
        const visitNo = await nextDocumentNumber(prisma, clinicId, "visit_no");
        const visit = await prisma.patientVisit.create({
          data: {
            clinicId,
            branchId: branch.id,
            patientId: patient.id,
            visitNo,
            registeredAt: new Date(startsAt.getTime() - 15 * 60000),
            consultantDoctorId: doctor.id,
            appointmentId: appointment.id,
            status: "closed",
            createdById: users.receptionist,
            vitals: {
              create: {
                clinicId,
                bpSystolic: faker.number.int({ min: 105, max: 150 }),
                bpDiastolic: faker.number.int({ min: 65, max: 95 }),
                pulse: faker.number.int({ min: 60, max: 100 }),
                temperatureC: D(faker.number.float({ min: 36.4, max: 37.6, fractionDigits: 1 }).toFixed(1)),
                spo2: faker.number.int({ min: 95, max: 99 }),
                weightKg: D(faker.number.float({ min: 18, max: 95, fractionDigits: 1 }).toFixed(1)),
                examFindings: { Chest: "Clear", CVS: "S1 S2 normal" },
                recordedAt: startsAt,
              },
            },
          },
        });

        // Invoice
        const items = [svc.get(pick(["OPD", "OPD", "FUP"]))!];
        if (faker.number.int({ min: 1, max: 5 }) === 1) items.push(svc.get(pick(["IMGREV", "DRESS", "SUTREM"]))!);
        const subtotal = items.reduce((sum, s) => sum.plus(s.price), D(0));
        const jYear = gregorianToJalali(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()).jy;
        const invoice = await prisma.invoice.create({
          data: {
            clinicId,
            branchId: branch.id,
            patientId: patient.id,
            visitId: visit.id,
            invoiceNo: await nextDocumentNumber(prisma, clinicId, "invoice_no", { year: jYear }),
            issuedAt: startsAt,
            status: "issued",
            subtotal,
            discount: D(0),
            total: subtotal,
            createdById: users.receptionist,
            items: {
              create: items.map((s, i) => ({ clinicId, serviceId: s.id, description: s.name, quantity: 1, unitPrice: s.price, amount: s.price, sortOrder: i })),
            },
          },
        });

        // Payment: 75% full, 15% partial, 10% unpaid
        const payRoll = faker.number.int({ min: 1, max: 100 });
        if (payRoll > 90) continue;
        const amount = payRoll <= 75 ? subtotal : subtotal.div(2).toDecimalPlaces(2);
        const payment = await prisma.payment.create({
          data: {
            clinicId,
            branchId: branch.id,
            patientId: patient.id,
            paymentMethodId: cash,
            amount,
            receivedAt: startsAt,
            createdById: users.receptionist,
            allocations: { create: { clinicId, invoiceId: invoice.id, amount, createdById: users.receptionist } },
          },
        });
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: { status: amount.equals(subtotal) ? "paid" : "partially_paid" },
        });
        await prisma.paymentReceipt.create({
          data: {
            clinicId,
            paymentId: payment.id,
            patientId: patient.id,
            visitId: visit.id,
            receiptNo: await nextDocumentNumber(prisma, clinicId, "receipt_no", { year: jYear }),
            issuedAt: startsAt,
            amountInWords: amountInWordsEn(amount.toFixed(2)),
            createdById: users.receptionist,
          },
        });
        await prisma.financialTransaction.create({
          data: {
            clinicId,
            branchId: branch.id,
            occurredAt: startsAt,
            kind: "payment",
            direction: "in",
            amount,
            paymentId: payment.id,
            createdById: users.receptionist,
          },
        });
        paymentCount += 1;
      }
    }

    // ── Expenses in the last month (with ledger entries)
    for (let i = 0; i < 8; i += 1) {
      const category = pick(categories);
      const spentAt = faker.date.recent({ days: 30, refDate: now });
      const amount = D(faker.number.int({ min: 5, max: 400 }) * 100);
      const expense = await prisma.clinicExpense.create({
        data: {
          clinicId,
          branchId: branch.id,
          categoryId: category.id,
          paymentMethodId: cash,
          amount,
          spentAt,
          description: `${(category.name as { en: string }).en} (sample)`,
          createdById: users.accountant,
        },
      });
      await prisma.financialTransaction.create({
        data: { clinicId, branchId: branch.id, occurredAt: spentAt, kind: "expense", direction: "out", amount, expenseId: expense.id, createdById: users.accountant },
      });
    }

    // ── Pending website booking requests
    const jNow = gregorianToJalali(today.year, today.month, today.day).jy;
    for (let i = 0; i < 3; i += 1) {
      const [given] = pick(GIVEN_MALE);
      const [family] = pick(FAMILY);
      await prisma.appointmentRequest.create({
        data: {
          clinicId,
          requestNo: await nextDocumentNumber(prisma, clinicId, "appointment_request_no", { year: jNow }),
          fullName: `${given} ${family}`,
          phone: phone(),
          preferredDate: new Date(Date.UTC(today.year, today.month - 1, today.day + 2 + i)),
          preferredTime: pick(["09:00", "10:20", "11:40"]),
          reason: pick(en.booking.reasons as string[]),
          locale: pick(["fa", "ps", "en"] as const),
        },
      });
    }

    console.log(
      `Seeded clinic "${clinic.name}": 4 users, 30 patients, ${appointmentCount} appointments, ${paymentCount} payments, website content in en/fa/ps.`,
    );
    console.log("Demo logins (password = SEED_USER_PASSWORD): admin@, doctor@, reception@, accountant@dockter.local");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
