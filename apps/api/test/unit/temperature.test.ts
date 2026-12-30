import { describe, expect, it } from "vitest";
import { fromCelsius, medicineLabel, prescriptionItemSchema, toCelsius, vitalsSchema } from "@arya-hms/shared";

describe("temperature", () => {
  it("converts between °F and °C with one decimal", () => {
    expect(toCelsius(98.6, "F")).toBe(37);
    expect(toCelsius(101.3, "F")).toBe(38.5);
    expect(toCelsius(37.4, "C")).toBe(37.4);
    expect(fromCelsius(37, "F")).toBe(98.6);
    expect(fromCelsius(38.5, "C")).toBe(38.5);
  });

  it("rejects body temperatures that make no sense in the chosen unit", () => {
    expect(vitalsSchema.safeParse({ temperature: 98.6, temperatureUnit: "C" }).success).toBe(false);
    expect(vitalsSchema.safeParse({ temperature: 98.6, temperatureUnit: "F" }).success).toBe(true);
    expect(vitalsSchema.safeParse({ bpSystolic: 80, bpDiastolic: 120 }).success).toBe(false);
  });
});

describe("prescription lines", () => {
  it("writes medicines the way the paper prescription does", () => {
    expect(medicineLabel({ dosageForm: "TAB", name: "Panadol", strength: "500mg" })).toBe("TAB PANADOL 500MG");
    expect(medicineLabel({ dosageForm: "SYP", name: "Brufen", strength: null })).toBe("SYP BRUFEN");
  });

  it("requires a duration unit when a duration is given", () => {
    const base = { medicineId: "0194d6a2-7b3c-7d4e-8f90-123456789abc", frequency: "OD", route: "ORAL" };
    expect(prescriptionItemSchema.safeParse({ ...base, durationValue: 5 }).success).toBe(false);
    expect(prescriptionItemSchema.safeParse({ ...base, durationValue: 5, durationUnit: "days" }).success).toBe(true);
  });
});
