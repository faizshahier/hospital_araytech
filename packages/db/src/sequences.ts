/**
 * Sequential document numbers per clinic: patient codes (P96762), visit numbers (OP08536),
 * receipt numbers per Solar Hijri year (R140500001). The increment is a single atomic UPSERT, so two
 * receptionists saving at the same moment can never get the same number.
 */
import type { SequenceKind } from "@arya-hms/shared";
import type { PrismaClient } from "./generated/prisma/client";

type RawCapable = Pick<PrismaClient, "$queryRaw">;

/** Kinds that restart every year. */
const YEARLY: ReadonlySet<SequenceKind> = new Set<SequenceKind>(["receipt_no", "invoice_no", "appointment_request_no"]);

export async function nextSequenceValue(
  client: RawCapable,
  clinicId: string,
  kind: SequenceKind,
  year?: number,
): Promise<number> {
  const y = YEARLY.has(kind) ? (year ?? 0) : 0;
  if (YEARLY.has(kind) && !year) throw new Error(`Sequence ${kind} needs a year`);
  const rows = await client.$queryRaw<{ last_value: number }[]>`
    INSERT INTO number_sequences (clinic_id, kind, year, last_value, updated_at)
    VALUES (${clinicId}::uuid, ${kind}::"SequenceKind", ${y}, 1, now())
    ON CONFLICT (clinic_id, kind, year)
    DO UPDATE SET last_value = number_sequences.last_value + 1, updated_at = now()
    RETURNING last_value`;
  const value = rows[0]?.last_value;
  if (value === undefined) throw new Error("Sequence increment returned no row");
  return Number(value);
}

export interface SequenceFormat {
  prefix: string;
  /** Minimum digits of the counter part (zero-padded). */
  pad: number;
}

export const DEFAULT_SEQUENCE_FORMATS: Record<SequenceKind, SequenceFormat> = {
  patient_code: { prefix: "P", pad: 5 },
  visit_no: { prefix: "OP", pad: 5 },
  receipt_no: { prefix: "R", pad: 5 },
  invoice_no: { prefix: "INV", pad: 5 },
  appointment_request_no: { prefix: "WR", pad: 4 },
};

/** P + 00042 -> "P00042"; yearly kinds include the year: R + 1405 + 00007 -> "R140500007". */
export function formatSequence(kind: SequenceKind, value: number, year?: number, prefix?: string): string {
  const fmt = DEFAULT_SEQUENCE_FORMATS[kind];
  const counter = String(value).padStart(fmt.pad, "0");
  return `${prefix ?? fmt.prefix}${YEARLY.has(kind) && year ? String(year) : ""}${counter}`;
}

export async function nextDocumentNumber(
  client: RawCapable,
  clinicId: string,
  kind: SequenceKind,
  opts: { year?: number; prefix?: string } = {},
): Promise<string> {
  const value = await nextSequenceValue(client, clinicId, kind, opts.year);
  return formatSequence(kind, value, opts.year, opts.prefix);
}
