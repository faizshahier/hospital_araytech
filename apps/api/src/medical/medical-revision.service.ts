import { Global, Injectable, Module } from "@nestjs/common";
import type { MedicalRevisionEntity, MedicalRevisionSnapshot, MedicalRevisionView } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import type { AuthUser } from "../auth/auth.types";
import { CryptoService } from "../common/crypto.service";
import { PrismaService, type ScopedTx } from "../prisma/prisma.service";

/**
 * Keeps what a clinical entry said before it was edited or removed. The copy is encrypted like the entry itself and the
 * table is append-only (database trigger).
 */
@Injectable()
export class MedicalRevisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  /** Edits of one entry run one after another, so each revision holds exactly the version it replaced. Call before reading it. */
  async lock(tx: ScopedTx, entityId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`medical:${entityId}`})::bigint)`;
  }

  /** Must run in the transaction that makes the change: if the copy cannot be kept, the change does not happen. */
  async keep(
    tx: ScopedTx,
    actor: AuthUser,
    entry: { patientId: string; entityId: string; action: "update" | "delete" } & MedicalRevisionSnapshot,
  ): Promise<void> {
    await tx.medicalRevision.create({
      data: {
        patientId: entry.patientId,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        snapshotEnc: this.crypto.encrypt(JSON.stringify(entry.snapshot)),
        createdById: actor.id,
      } as Prisma.MedicalRevisionUncheckedCreateInput,
    });
  }

  async list(patientId: string, entityId?: string): Promise<MedicalRevisionView[]> {
    const rows = await this.prisma.db.medicalRevision.findMany({ where: { patientId, entityId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 });
    const actorIds = [...new Set(rows.flatMap((r) => r.createdById ?? []))];
    // Staff who have left (soft-deleted) must still be named.
    const users = await this.prisma.db.user.findMany({ where: { id: { in: actorIds }, deletedAt: undefined }, select: { id: true, fullName: true } });
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map(
      (r) =>
        ({
          id: r.id,
          entityId: r.entityId,
          entityType: r.entityType as MedicalRevisionEntity,
          action: r.action as "update" | "delete",
          changedAt: r.createdAt.toISOString(),
          changedBy: (r.createdById && names.get(r.createdById)) || null,
          snapshot: JSON.parse(this.crypto.decrypt(r.snapshotEnc)),
        }) as MedicalRevisionView,
    );
  }
}

@Global()
@Module({ providers: [MedicalRevisionService], exports: [MedicalRevisionService] })
export class MedicalRevisionModule {}
