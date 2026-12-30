import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import { createPrismaClient, scopedClient, withSoftDelete, type PrismaClient } from "@arya-hms/db";
import { env } from "../config/env";
import type { AppClsStore } from "../context/cls";

/** A transaction of the clinic-scoped client (every query inside is still limited to the clinic). */
export type ScopedDb = PrismaService["db"];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ScopedTx = Parameters<Extract<Parameters<ScopedDb["$transaction"]>[0], (...args: any[]) => any>>[0];

@Injectable()
export class PrismaService implements OnModuleDestroy {
  /** Raw client. Only for infrastructure (health checks, sequences). */
  readonly base: PrismaClient = createPrismaClient({ connectionString: env.DATABASE_URL });

  /** Clinic-scoped client: every query is limited to the signed-in user's clinic. Use this in services. */
  readonly db = scopedClient(this.base, () => this.cls.get("clinicId"));

  /** Soft-delete aware but NOT clinic-scoped — only for auth flows that run before the clinic is known. */
  readonly auth = withSoftDelete(this.base);

  constructor(private readonly cls: ClsService<AppClsStore>) {}

  async onModuleDestroy() {
    await this.base.$disconnect();
  }
}
