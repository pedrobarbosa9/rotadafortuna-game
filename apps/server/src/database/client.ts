import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from './generated/client';

export type Database = PrismaClient;

/** Único ponto que conhece o banco concreto. Migrar para PostgreSQL é trocar este adaptador. */
export function connectDatabase(file: string): Database {
  const adapter = new PrismaBetterSqlite3({ url: `file:${file}` });
  return new PrismaClient({ adapter });
}
