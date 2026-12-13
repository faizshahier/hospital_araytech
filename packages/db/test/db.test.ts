/**
 * Integration tests against TEST_DATABASE_URL (never the development database).
 * Each run creates its own clinics with unique slugs, so runs do not interfere.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ClinicScopeError,
  FieldCrypto,
  Prisma,
  createPrismaClient,
  formatSequence,
  nextDocumentNumber,
  scopedClient,
  softDelete,
  type PrismaClient,
} from "../src";

try {
  process.loadEnvFile(path.resolve(__dirname, "../../../.env"));
} catch {
  /* CI */
}

const crypto = new FieldCrypto({
  encryptionKey: Buffer.alloc(32, 7),
  hmacKey: Buffer.alloc(32, 9),
});

describe("FieldCrypto", () => {
  it("round-trips and uses a fresh IV each time", () => {
    const a = crypto.encrypt("Lumbar disc herniation L4-L5");
    const b = crypto.encrypt("Lumbar disc herniation L4-L5");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1:")).toBe(true);
    expect(crypto.decrypt(a)).toBe("Lumbar disc herniation L4-L5");
  });
  it("detects tampering", () => {
    const parts = crypto.encrypt("secret").split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => crypto.decrypt(parts.join(":"))).toThrow();
  });
  it("hashes national IDs independent of digit style and separators", () => {
    expect(crypto.hashNationalId("۱۲۳۴-۵۶۷۸")).toBe(crypto.hashNationalId("1234 5678"));
    expect(crypto.hashNationalId("12345678")).not.toBe(crypto.hashNationalId("12345679"));
  });
});

describe("sequence formatting", () => {
  it("formats document numbers", () => {
    expect(formatSequence("patient_code", 42)).toBe("P00042");
    expect(formatSequence("visit_no", 8536)).toBe("OP08536");
    expect(formatSequence("receipt_no", 7, 1405)).toBe("R140500007");
  });
});

describe("database rules", () => {
  let base: PrismaClient;
  let clinicA: string;
  let clinicB: string;
  let branchA: string;
  let current: string | undefined;

  beforeAll(async () => {
    base = createPrismaClient({ connectionString: process.env.TEST_DATABASE_URL });
    const suffix = randomUUID().slice(0, 8);
    clinicA = (await base.clinic.create({ data: { name: "Test A", slug: `test-a-${suffix}` } })).id;
    clinicB = (await base.clinic.create({ data: { name: "Test B", slug: `test-b-${suffix}` } })).id;
    branchA = (await base.clinicBranch.create({ data: { clinicId: clinicA, name: "Main" } })).id;
  });

  afterAll(async () => {
    await base?.$disconnect();
  });

  const patientData = (code: string) => ({
    patientCode: code,
    nameLatin: `Test Patient ${code}`,
    sex: "male" as const,
  });

  it("scopes every query to the current clinic and stamps creates", async () => {
    const db = scopedClient(base, () => current);
    current = clinicA;
    const p = await db.patient.create({ data: patientData("PA1") as Prisma.PatientUncheckedCreateInput });
    expect(p.clinicId).toBe(clinicA);

    current = clinicB;
    await db.patient.create({ data: patientData("PB1") as Prisma.PatientUncheckedCreateInput });
    const visibleToB = await db.patient.findMany();
    expect(visibleToB.map((x) => x.patientCode)).toEqual(["PB1"]);
    // Clinic B cannot read or change clinic A's patient, even by id.
    expect(await db.patient.findUnique({ where: { id: p.id } })).toBeNull();
    const updated = await db.patient.updateMany({ where: { id: p.id }, data: { nameLatin: "Hacked" } });
    expect(updated.count).toBe(0);
  });

  it("rejects a create that names another clinic", async () => {
    const db = scopedClient(base, () => clinicB);
    await expect(
      db.patient.create({ data: { ...patientData("PX"), clinicId: clinicA } as Prisma.PatientUncheckedCreateInput }),
    ).rejects.toBeInstanceOf(ClinicScopeError);
  });

  it("refuses to run without a clinic in context", async () => {
    const db = scopedClient(base, () => undefined);
    await expect(db.patient.findMany()).rejects.toBeInstanceOf(ClinicScopeError);
  });

  it("hides soft-deleted rows and allows reusing their unique code", async () => {
    const db = scopedClient(base, () => clinicA);
    await db.patient.create({ data: patientData("PSD") as Prisma.PatientUncheckedCreateInput });
    await expect(db.patient.deleteMany({ where: { patientCode: "PSD" } })).rejects.toBeInstanceOf(ClinicScopeError);
    expect(await softDelete(db as never, "Patient", { patientCode: "PSD" })).toBe(1);
    expect(await db.patient.findFirst({ where: { patientCode: "PSD" } })).toBeNull();
    // Still there when asked for explicitly
    expect(await db.patient.findFirst({ where: { patientCode: "PSD", deletedAt: { not: null } } })).not.toBeNull();
    // The partial unique index allows a new active patient with the same code
    await db.patient.create({ data: patientData("PSD") as Prisma.PatientUncheckedCreateInput });
    // …but not two active ones
    await expect(db.patient.create({ data: patientData("PSD") as Prisma.PatientUncheckedCreateInput })).rejects.toThrow();
  });

  it("hands out unique sequential numbers under concurrency", async () => {
    const numbers = await Promise.all(
      Array.from({ length: 25 }, () => nextDocumentNumber(base, clinicA, "receipt_no", { year: 1405 })),
    );
    expect(new Set(numbers).size).toBe(25);
    expect([...numbers].sort()[0]).toBe("R140500001");
  });

  it("keeps the ledger append-only and completed payments immutable", async () => {
    const db = scopedClient(base, () => clinicA);
    const patient = await db.patient.create({ data: patientData("PLEDGER") as Prisma.PatientUncheckedCreateInput });
    const method = await db.paymentMethod.create({
      data: { key: "cash", printLabel: "CASH", name: { en: "Cash" } } as unknown as Prisma.PaymentMethodUncheckedCreateInput,
    });
    const payment = await db.payment.create({
      data: {
        branchId: branchA,
        patientId: patient.id,
        paymentMethodId: method.id,
        amount: new Prisma.Decimal("500.00"),
      } as Prisma.PaymentUncheckedCreateInput,
    });
    const entry = await db.financialTransaction.create({
      data: { kind: "payment", direction: "in", amount: new Prisma.Decimal("500.00"), paymentId: payment.id } as Prisma.FinancialTransactionUncheckedCreateInput,
    });
    await expect(
      db.financialTransaction.update({ where: { id: entry.id }, data: { amount: new Prisma.Decimal("1.00") } }),
    ).rejects.toThrow(/append-only/);
    await expect(db.financialTransaction.delete({ where: { id: entry.id } })).rejects.toThrow(/append-only/);
    await expect(
      db.payment.update({ where: { id: payment.id }, data: { amount: new Prisma.Decimal("1.00") } }),
    ).rejects.toThrow(/immutable/);
    // Status may change (a reversal marks the original as reversed)
    const reversed = await db.payment.update({ where: { id: payment.id }, data: { status: "reversed" } });
    expect(reversed.status).toBe("reversed");
  });

  it("rejects negative or zero money", async () => {
    const db = scopedClient(base, () => clinicA);
    await expect(
      db.financialTransaction.create({
        data: { kind: "expense", direction: "out", amount: new Prisma.Decimal("0") } as Prisma.FinancialTransactionUncheckedCreateInput,
      }),
    ).rejects.toThrow();
  });
});
