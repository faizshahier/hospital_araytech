import { describe, expect, it } from "vitest";
import { canTransition } from "@arya-hms/shared";
import { daySlots, findBlock, kabulPosition, overlaps, type ScheduleBlock } from "../../src/appointments/scheduling";
import { ageInYears, sniffDocumentType } from "../../src/patients/patients.service";

// Saturday 09:00–13:00 in Kabul, 20-minute slots. 2026-11-28 is a Saturday.
const blocks: ScheduleBlock[] = [{ weekday: 6, startMinute: 540, endMinute: 780, slotMinutes: 20, isActive: true }];
const at = (iso: string) => new Date(iso);

describe("scheduling rules", () => {
  it("places instants in Kabul time", () => {
    expect(kabulPosition(at("2026-11-28T04:30:00Z"))).toEqual({ weekday: 6, minute: 540, date: "2026-11-28" });
  });

  it("accepts appointments inside the doctor's hours only", () => {
    expect(findBlock(blocks, at("2026-11-28T04:30:00Z"), at("2026-11-28T04:50:00Z"))).toBeDefined(); // 09:00–09:20
    expect(findBlock(blocks, at("2026-11-28T08:20:00Z"), at("2026-11-28T08:40:00Z"))).toBeUndefined(); // 12:50–13:10 runs past 13:00
    expect(findBlock(blocks, at("2026-11-29T04:30:00Z"), at("2026-11-29T04:50:00Z"))).toBeUndefined(); // Sunday
  });

  it("detects overlaps (touching ends do not overlap)", () => {
    const a = { startsAt: at("2026-11-28T04:30:00Z"), endsAt: at("2026-11-28T04:50:00Z") };
    expect(overlaps(a, { startsAt: at("2026-11-28T04:40:00Z"), endsAt: at("2026-11-28T05:00:00Z") })).toBe(true);
    expect(overlaps(a, { startsAt: at("2026-11-28T04:50:00Z"), endsAt: at("2026-11-28T05:10:00Z") })).toBe(false);
  });

  it("builds the day's slots and marks taken and past ones", () => {
    const busy = [{ startsAt: at("2026-11-28T04:50:00Z"), endsAt: at("2026-11-28T05:10:00Z") }]; // 09:20–09:40
    const slots = daySlots("2026-11-28", blocks, busy, at("2026-11-28T04:40:00Z")); // now 09:10
    expect(slots).toHaveLength(12);
    expect(slots[0]!.available).toBe(false); // 09:00 is in the past
    expect(slots[1]!.available).toBe(false); // 09:20 is taken
    expect(slots[2]!.available).toBe(true);
  });

  it("offers a slot for a longer service only when the whole service fits", () => {
    const busy = [{ startsAt: at("2026-11-28T05:30:00Z"), endsAt: at("2026-11-28T05:50:00Z") }]; // 10:00–10:20
    const slots = daySlots("2026-11-28", blocks, busy, at("2026-11-28T00:00:00Z"), 60);
    const free = (hhmm: string) => slots.find((s) => s.startsAt.toISOString() === new Date(`2026-11-28T${hhmm}:00+04:30`).toISOString())?.available;
    expect(free("09:00")).toBe(true); // 09:00–10:00 ends as the busy one starts
    expect(free("09:20")).toBe(false); // would run into 10:00
    expect(free("10:20")).toBe(true);
    expect(free("12:00")).toBe(true); // 12:00–13:00 ends with the block
    expect(free("12:20")).toBe(false); // would run past 13:00
    expect(slots).toHaveLength(12); // the grid stays the doctor's 20-minute slots
  });

  it("allows only valid status changes", () => {
    expect(canTransition("scheduled", "checked_in")).toBe(true);
    expect(canTransition("checked_in", "completed")).toBe(true);
    expect(canTransition("completed", "cancelled")).toBe(false);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
  });
});

describe("patients helpers", () => {
  it("computes age from date of birth in Kabul time, or uses the estimate", () => {
    const now = at("2026-11-28T00:00:00Z");
    expect(ageInYears({ dateOfBirth: at("2000-11-28T00:00:00Z"), estimatedAgeYears: null }, now)).toBe(26);
    expect(ageInYears({ dateOfBirth: at("2000-11-29T00:00:00Z"), estimatedAgeYears: null }, now)).toBe(25);
    expect(ageInYears({ dateOfBirth: null, estimatedAgeYears: 40 }, now)).toBe(40);
  });

  it("recognises document types by content", () => {
    expect(sniffDocumentType(Buffer.from("%PDF-1.7 rest of file"))?.mime).toBe("application/pdf");
    expect(sniffDocumentType(Buffer.from("MZ executable file here"))).toBeNull();
  });
});
