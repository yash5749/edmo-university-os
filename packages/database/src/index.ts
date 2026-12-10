import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export { PrismaClient };

export function createPrismaAdapter(connectionString: string): PrismaPg {
  if (!connectionString.trim()) throw new Error('DATABASE_URL is required.');
  return new PrismaPg({ connectionString });
}
