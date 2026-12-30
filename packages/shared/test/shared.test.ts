import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  addMoney,
  amountInWordsEn,
  dayRange,
  formatDate,
  formatMonthYear,
  formatMoney,
  fromZonedWallTime,
  gregorianToJalali,
  hasAllPermissions,
  isJalaliLeapYear,
  jalaliMonthLength,
  jalaliMonthRange,
  jalaliToGregorian,
  loginSchema,
  findInteractions,
  matchingAllergens,
  negotiateLocale,
  normalizeMoney,
  normalizePhone,
  parseCalendarDate,
  phoneSchema,
  subtractMoney,
  toLatinDigits,
  toPersianDigits,
} from "../src";

describe("allergy check", () => {
  const hits = (allergen: string, name: string, genericName?: string) => matchingAllergens({ name, genericName }, [allergen]).length > 0;
  it("recognises names, drug families, brands and Dari spellings", () => {
    expect(hits("Penicillin", "AMOXICILLIN 500MG")).toBe(true);
    expect(hits("penicilin", "AUGMENTIN")).toBe(true);
    expect(hits("پنسلین", "AMPICLOX", "Ampicillin + Cloxacillin")).toBe(true);
    expect(hits("پنی‌سیلین", "CO-AMOXICLAV")).toBe(true);
    expect(hits("Aspirin", "BRUFEN")).toBe(true);
    expect(hits("Sulfa drugs", "SEPTRIN")).toBe(true);
    expect(hits("Allergic to tramadol", "TRAMADOL50")).toBe(true);
  });
  it("does not warn about unrelated medicines", () => {
    expect(hits("Penicillin", "PANADOL")).toBe(false);
    expect(hits("Sulfa", "FERROUS SULFATE")).toBe(false);
    expect(hits("سفیدهٔ تخم مرغ", "CEFIXIME")).toBe(false);
    expect(hits("No known drug allergy", "AMOXICILLIN")).toBe(false);
  });
});

describe("drug interactions", () => {
  const risk = (a: string, b: string) => findInteractions({ name: a }, [{ name: b }])[0]?.risk;
  it("warns in both directions, by brand or generic name", () => {
    expect(risk("WARFARIN", "BRUFEN")).toBe("bleeding");
    expect(risk("BRUFEN", "WARFARIN")).toBe("bleeding");
    expect(risk("TIZANIDINE", "CIPROFLOXACIN 500MG")).toBe("low_pressure");
    expect(risk("LISINOPRIL", "ALDACTONE")).toBe("potassium");
    expect(risk("TRAMADOL", "DIAZEPAM")).toBe("breathing");
    expect(risk("DICLOFENAC", "IBUPROFEN")).toBe("bleeding");
  });
  it("stays silent for unrelated, repeated and topical medicines", () => {
    expect(risk("PANADOL", "OMEPRAZOLE")).toBeUndefined();
    expect(risk("BRUFEN", "BRUFEN")).toBeUndefined();
    expect(findInteractions({ name: "BRUFEN", genericName: "Ibuprofen" }, [{ name: "IBUGESIC", genericName: "ibuprofen" }])).toEqual([]);
    expect(findInteractions({ name: "WARFARIN" }, [{ name: "VOLTAREN", genericName: "Diclofenac", dosageForm: "GEL" }])).toEqual([]);
  });
});

describe("digits", () => {
  it("converts Persian and Arabic digits to Latin", () => {
    expect(toLatinDigits("۰۷۸۷-٦٥٤")).toBe("0787-654");
  });
  it("converts Latin digits to Persian", () => {
    expect(toPersianDigits("1403/01/15")).toBe("۱۴۰۳/۰۱/۱۵");
  });
});

describe("phone", () => {
  it("normalizes local Afghan formats to E.164", () => {
    expect(normalizePhone("0787654751")).toBe("+93787654751");
    expect(normalizePhone("۰۷۸۷ ۶۵۴ ۷۵۱")).toBe("+93787654751");
    expect(normalizePhone("0093 78 765 4751")).toBe("+93787654751");
    expect(normalizePhone("+93 78 765 4751")).toBe("+93787654751");
  });
  it("rejects invalid numbers", () => {
    expect(normalizePhone("12")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(phoneSchema.safeParse("abc").success).toBe(false);
  });
});

describe("Solar Hijri", () => {
  it("converts known Nowruz dates", () => {
    expect(gregorianToJalali(2024, 3, 20)).toEqual({ jy: 1403, jm: 1, jd: 1 });
    expect(gregorianToJalali(2025, 3, 21)).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(jalaliToGregorian(1405, 1, 1)).toEqual({ gy: 2026, gm: 3, gd: 21 });
  });
  it("round-trips every day of a year", () => {
    for (let d = 0; d < 366; d += 1) {
      const date = new Date(Date.UTC(2026, 0, 1 + d));
      const j = gregorianToJalali(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
      const g = jalaliToGregorian(j.jy, j.jm, j.jd);
      expect([g.gy, g.gm, g.gd]).toEqual([date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]);
    }
  });
  it("knows leap years and month lengths", () => {
    expect(isJalaliLeapYear(1403)).toBe(true);
    expect(isJalaliLeapYear(1404)).toBe(false);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
    expect(jalaliMonthLength(1404, 1)).toBe(31);
    expect(jalaliMonthLength(1404, 7)).toBe(30);
  });
});

describe("Kabul time zone", () => {
  it("maps Kabul wall time to UTC (+4:30)", () => {
    expect(fromZonedWallTime({ year: 2026, month: 11, day: 21, hour: 9 }).toISOString()).toBe(
      "2026-11-21T04:30:00.000Z",
    );
  });
  it("builds a Solar Hijri month range in Kabul time", () => {
    // Hamal 1405 = 2026-03-21 … 2026-04-20 (31 days)
    const { start, end } = jalaliMonthRange(1405, 1);
    expect(start.toISOString()).toBe("2026-03-20T19:30:00.000Z");
    expect(end.toISOString()).toBe("2026-04-20T19:30:00.000Z");
  });
  it("builds the Kabul day for an instant late in the UTC day", () => {
    // 21:00Z on 20 Nov is already 01:30 on 21 Nov in Kabul
    const { start } = dayRange(new Date("2026-11-20T21:00:00Z"));
    expect(start.toISOString()).toBe("2026-11-20T19:30:00.000Z");
  });
  it("formats Solar Hijri dates in Dari and Gregorian in English", () => {
    const d = new Date("2026-03-21T06:00:00Z");
    expect(formatDate(d, "fa", { digits: "latin" })).toContain("1405");
    expect(formatDate(d, "fa")).toContain("۱۴۰۵");
    expect(formatDate(d, "en")).toBe("21/03/2026");
  });
  it("writes Afghan month names in Dari and Pashto, with no era and in Kabul time", () => {
    // 20:00Z on 3 Dec is already 4 Dec (13 Qaws 1405) in Kabul
    const d = new Date("2026-12-03T20:00:00Z");
    expect(formatDate(d, "fa", { style: "long", digits: "latin" })).toBe("13 قوس 1405");
    expect(formatDate(d, "ps", { style: "long", digits: "latin" })).toBe("13 لیندۍ 1405");
    expect(formatDate(d, "ps", { style: "long" })).toBe("۱۳ لیندۍ ۱۴۰۵");
    expect(formatDate(d, "ps", { digits: "latin" })).toBe("1405/09/13");
    expect(formatDate(d, "fa", { digits: "latin", withTime: true })).toBe("1405/09/13، 00:30");
    expect(formatMonthYear(d, "ps", "latin")).toBe("لیندۍ 1405");
    expect(formatMonthYear(d, "fa")).toBe("قوس ۱۴۰۵");
    expect(formatMonthYear(d, "en")).toBe("December 2026");
    expect(formatDate(d, "ps", { style: "long" })).not.toMatch(/AP|[A-Za-z]/);
  });
  it("parses typed dates in both calendars", () => {
    expect(parseCalendarDate("۱۴۰۵/۰۱/۰۱", "persian")?.toISOString()).toBe("2026-03-20T19:30:00.000Z");
    expect(parseCalendarDate("2026-03-21", "gregory")?.toISOString()).toBe("2026-03-20T19:30:00.000Z");
    expect(parseCalendarDate("1404/12/30", "persian")).toBeNull(); // 1404 is not a leap year
    expect(parseCalendarDate("2026-02-30", "gregory")).toBeNull();
  });
});

describe("money", () => {
  it("normalizes input without floats", () => {
    expect(normalizeMoney("۱٬۲۵۰")).toBe("1250.00");
    expect(normalizeMoney("1,250.5")).toBe("1250.50");
    expect(normalizeMoney("0.1")).toBe("0.10");
    expect(normalizeMoney("12.345")).toBeNull();
  });
  it("adds exactly", () => {
    expect(addMoney("0.10", "0.20")).toBe("0.30");
    expect(subtractMoney("1000.00", "250.50")).toBe("749.50");
  });
  it("formats AFN", () => {
    expect(formatMoney("1250", "en")).toBe("1,250.00 AFN");
    expect(formatMoney("1250", "fa", { digits: "latin" })).toContain("؋");
  });
});

describe("amount in words", () => {
  it("writes receipt amounts in English", () => {
    expect(amountInWordsEn("500")).toBe("Five Hundred");
    expect(amountInWordsEn("1525.50")).toBe("One Thousand Five Hundred Twenty-Five and Fifty Puls");
    expect(amountInWordsEn("2000000")).toBe("Two Million");
    expect(amountInWordsEn("0")).toBe("Zero");
  });
});

describe("locales", () => {
  it("negotiates Accept-Language", () => {
    expect(negotiateLocale("fa-AF,fa;q=0.9,en;q=0.5")).toBe("fa");
    expect(negotiateLocale("ps")).toBe("ps");
    expect(negotiateLocale("prs-AF")).toBe("fa");
    expect(negotiateLocale("de,en;q=0.8")).toBe("en");
    expect(negotiateLocale(undefined)).toBe("fa");
  });
});

describe("permissions", () => {
  it("gives Super Admin every permission", () => {
    expect([...DEFAULT_ROLE_PERMISSIONS.super_admin].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });
  it("follows the A3 matrix", () => {
    const { doctor, receptionist, accountant } = DEFAULT_ROLE_PERMISSIONS;
    expect(doctor).toContain(PERMISSIONS.MEDICAL_READ);
    expect(doctor).not.toContain(PERMISSIONS.PATIENTS_CREATE);
    expect(doctor).toContain(PERMISSIONS.APPOINTMENTS_READ_OWN);
    expect(receptionist).not.toContain(PERMISSIONS.MEDICAL_READ);
    expect(receptionist).toContain(PERMISSIONS.PAYMENTS_CREATE);
    expect(receptionist).not.toContain(PERMISSIONS.PAYMENTS_REFUND);
    expect(accountant).toContain(PERMISSIONS.REPORTS_FINANCIAL);
    expect(accountant).not.toContain(PERMISSIONS.MEDICAL_READ);
    for (const role of [doctor, receptionist, accountant]) {
      expect(role).not.toContain(PERMISSIONS.CMS_EDIT);
      expect(role).not.toContain(PERMISSIONS.USERS_MANAGE);
      expect(role).not.toContain(PERMISSIONS.AUDIT_READ);
    }
  });
  it("checks permission sets", () => {
    expect(hasAllPermissions(["a", "b"], ["a"])).toBe(true);
    expect(hasAllPermissions(["a"], ["a", "b"])).toBe(false);
  });
});

describe("schemas", () => {
  it("lower-cases login email", () => {
    const r = loginSchema.parse({ email: " Admin@Clinic.AF ", password: "x" });
    expect(r.email).toBe("admin@clinic.af");
  });
});
