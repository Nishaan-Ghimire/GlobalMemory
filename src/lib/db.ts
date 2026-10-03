import { PrismaClient } from "@prisma/client";

import { loadEnv } from "@/lib/env";

// Prisma resolves `env("DIRECT_DATABASE_URL")` when the client is constructed,
// so the value must exist first. Loading here keeps that guarantee in one place
// instead of relying on each entrypoint having loaded it.
loadEnv();

// Next.js dev hot-reloads modules; without a global cache each reload would
// open a fresh connection pool until Postgres refuses new ones.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Prisma error text can include query inputs. Transports log safe categories.
    log: [],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
