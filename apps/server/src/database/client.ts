import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import BetterSqlite from 'better-sqlite3';
import { PrismaClient } from './generated/client';

export type Database = PrismaClient;

/** Quanto uma gravação espera por outro programa que esteja usando o arquivo. */
const BUSY_TIMEOUT_MS = 5_000;

/**
 * Único ponto que conhece o banco concreto. Migrar para PostgreSQL é trocar este adaptador.
 *
 * No modo WAL a gravação vai para o fim de um arquivo ao lado (`-wal`), com uma ida ao disco em vez de várias,
 * e quem lê não espera quem grava. O `FULL` é dito porque, com WAL, há compilações do SQLite que partem de um
 * padrão mais fraco: nele, as últimas jogadas já mostradas na tela sumiriam se faltasse energia.
 *
 * Sem o `secure_delete`, apagar uma sala só marcaria o espaço como livre: os apelidos continuariam legíveis no
 * arquivo e em toda cópia feita depois, e a página promete que somem.
 */
export async function connectDatabase(file: string): Promise<Database> {
  const adapter = new PrismaBetterSqlite3({ url: `file:${file}`, timeout: BUSY_TIMEOUT_MS });
  const db = new PrismaClient({ adapter });
  await db.$queryRaw`PRAGMA journal_mode = WAL`;
  await db.$queryRaw`PRAGMA synchronous = FULL`;
  await db.$queryRaw`PRAGMA secure_delete = ON`;
  return db;
}

/**
 * Esvazia o `-wal`, que ainda guarda as páginas como eram antes de apagar. Devolve false se não deu agora: há uma
 * jogada sendo gravada, ou outro programa usando o banco. Não espera por ele, porque o driver pararia o jogo inteiro.
 *
 * Usa uma conexão própria: tirar a espera da conexão das salas faria a jogada que caísse nesse meio ser recusada.
 */
export async function emptyWriteAheadLog(db: Database): Promise<boolean> {
  const [main] = await db.$queryRaw<{ file: string }[]>`PRAGMA database_list`;
  const connection = new BetterSqlite(main!.file, { fileMustExist: true, timeout: 0 });
  try {
    const [result] = connection.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
    return result?.busy === 0;
  } finally {
    connection.close();
  }
}
