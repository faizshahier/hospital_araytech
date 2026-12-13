import { describe, expect, it } from "vitest";
import { addDaysIso, calToIso, isoToCal, monthGrid, shiftMonth, todayIso, weekdayOfIso } from "./calendar";

describe("calendar math for the booking date picker", () => {
  it("converts between ISO dates and Solar Hijri", () => {
    expect(isoToCal("2026-11-22", "persian")).toEqual({ y: 1405, m: 9, d: 1 }); // 1 Qaws 1405
    expect(calToIso({ y: 1405, m: 9, d: 3 }, "persian")).toBe("2026-11-24");
    expect(isoToCal("2026-11-22", "gregory")).toEqual({ y: 2026, m: 11, d: 22 });
  });

  it("builds a Saturday-first Solar Hijri month grid", () => {
    const rows = monthGrid(1405, 9, "persian", 6); // Qaws 1405 starts on Sunday 22 Nov 2026
    expect(rows[0]).toEqual([null, "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
    const days = rows.flat().filter(Boolean);
    expect(days).toHaveLength(30); // Qaws has 30 days
    expect(rows.every((r) => r.length === 7)).toBe(true);
  });

  it("builds a Sunday-first Gregorian month grid", () => {
    const rows = monthGrid(2026, 2, "gregory", 0); // February 2026 starts on Sunday
    expect(rows[0]![0]).toBe("2026-02-01");
    expect(rows.flat().filter(Boolean)).toHaveLength(28);
  });

  it("moves across months and years", () => {
    expect(shiftMonth(1405, 12, 1)).toEqual({ y: 1406, m: 1 });
    expect(shiftMonth(1405, 1, -1)).toEqual({ y: 1404, m: 12 });
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOfIso("2026-11-24")).toBe(2); // Tuesday
  });

  it("uses today's date in Kabul", () => {
    // 21:00 UTC on 21 Nov is already 22 Nov in Kabul (UTC+4:30)
    expect(todayIso(new Date("2026-11-21T21:00:00Z"))).toBe("2026-11-22");
  });
});
