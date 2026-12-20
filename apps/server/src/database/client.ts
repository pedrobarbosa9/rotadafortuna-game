import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from './generated/client';

export type Database = PrismaClient;

/**
 * Único ponto que conhece o banco concreto. Migrar para PostgreSQL é trocar este adaptador.
 *
 * No modo WAL a gravação vai para o fim de um arquivo ao lado (`-wal`), com uma ida ao disco em vez de várias,
 * e quem lê não espera quem grava. O `FULL` é dito porque, com WAL, há compilações do SQLite que partem de um
 * padrão mais fraco: nele, as últimas jogadas já mostradas na tela sumiriam se faltasse energia.
 */
export async function connectDatabase(file: string): Promise<Database> {
  const adapter = new PrismaBetterSqlite3({ url: `file:${file}` });
  const db = new PrismaClient({ adapter });
  await db.$queryRaw`PRAGMA journal_mode = WAL`;
  await db.$queryRaw`PRAGMA synchronous = FULL`;
  return db;
}
