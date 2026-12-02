import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client';
let client: PrismaClient | undefined;
export function getPrisma() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('Configure DATABASE_URL em apps/api/.env.');
    const parsed = new URL(url);
    const key = process.env.DATABASE_RSA_PUBLIC_KEY;
    client = new PrismaClient({ adapter: new PrismaMariaDb(key ? {
      host: parsed.hostname, port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.slice(1)), cachingRsaPublicKey: key
    } : url) });
  }
  return client;
}
export async function disconnectDatabase() { await client?.$disconnect(); }

