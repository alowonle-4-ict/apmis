import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { apmisPrisma?: PrismaClient };

export const prisma = globalForPrisma.apmisPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.apmisPrisma = prisma;
