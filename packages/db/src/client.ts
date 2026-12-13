import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export interface CreatePrismaClientOptions {
  connectionString?: string;
  log?: ("query" | "info" | "warn" | "error")[];
}

/** Base (unscoped) Prisma client using the node-postgres driver adapter (Prisma 7). */
export function createPrismaClient(opts: CreatePrismaClientOptions = {}): PrismaClient {
  const connectionString = opts.connectionString ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter, log: opts.log ?? ["warn", "error"] });
}
