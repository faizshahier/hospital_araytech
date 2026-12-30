/**
 * Pure scheduling rules (no database): Kabul wall-clock positions of instants, schedule blocks, free slots.
 * Kept separate so they are unit-tested directly.
 */
import { fromZonedWallTime, toZonedWallTime } from "@arya-hms/shared";

export interface ScheduleBlock {
  weekday: number; // 0 = Sunday … 6 = Saturday
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
  isActive: boolean;
}

export interface Busy {
  startsAt: Date;
  endsAt: Date;
}

/** Weekday, minute of day and calendar date of an instant in Kabul. */
export function kabulPosition(at: Date) {
  const w = toZonedWallTime(at);
  const weekday = new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay();
  return { weekday, minute: w.hour * 60 + w.minute, date: `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}` };
}

/** The active block that fully contains [start, end) on one Kabul day, if any. */
export function findBlock(blocks: ScheduleBlock[], start: Date, end: Date): ScheduleBlock | undefined {
  const s = kabulPosition(start);
  const e = kabulPosition(new Date(end.getTime() - 1));
  if (s.date !== e.date) return undefined;
  const endMinute = e.minute + 1;
  return blocks.find((b) => b.isActive && b.weekday === s.weekday && b.startMinute <= s.minute && endMinute <= b.endMinute);
}

export function overlaps(a: Busy, b: Busy): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/**
 * All slots of one Kabul calendar day ("YYYY-MM-DD"), marked free or taken. With `durationMinutes` (a service
 * longer or shorter than the slot), a slot is free only when that whole length fits in the block and is free.
 */
export function daySlots(date: string, blocks: ScheduleBlock[], busy: Busy[], now: Date, durationMinutes?: number) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const slots: { startsAt: Date; endsAt: Date; available: boolean }[] = [];
  for (const b of blocks.filter((x) => x.isActive && x.weekday === weekday).sort((p, q) => p.startMinute - q.startMinute)) {
    for (let minute = b.startMinute; minute + b.slotMinutes <= b.endMinute; minute += b.slotMinutes) {
      const startsAt = fromZonedWallTime({ year: y, month: m, day: d, hour: Math.floor(minute / 60), minute: minute % 60 });
      const endsAt = new Date(startsAt.getTime() + b.slotMinutes * 60_000);
      const length = durationMinutes ?? b.slotMinutes;
      const need = { startsAt, endsAt: new Date(startsAt.getTime() + length * 60_000) };
      const fits = minute + length <= b.endMinute;
      slots.push({ startsAt, endsAt, available: fits && startsAt > now && !busy.some((x) => overlaps(need, x)) });
    }
  }
  return slots;
}
