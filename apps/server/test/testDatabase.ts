import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { ROOT } from '../src/config';

/**
 * O banco visto pelos testes, por fora do servidor. É o único lugar em que eles abrem o arquivo, para que
 * `postgres/testDatabase.ts` possa tomar o lugar deste (docs/TEST_PLAN.md).
 */
export interface TestDatabase {
  get(sql: string, ...params: unknown[]): unknown;
  all(sql: string, ...params: unknown[]): unknown[];
  run(sql: string, ...params: unknown[]): void;
  close(): void;
}

/** O SQLite guarda os apagados no arquivo e só existe em um: há testes que dependem disso. */
export const IS_SQLITE: boolean = true;

export function openDatabase(file: string, readonly = false): TestDatabase {
  const db = new Database(file, { readonly });
  // Regravar uma linha deixaria a versão anterior dela no arquivo, coisa que o servidor não faz.
  if (!readonly) db.pragma('secure_delete = ON');
  return {
    get: (sql, ...params) => db.prepare(sql).get(...params),
    all: (sql, ...params) => db.prepare(sql).all(...params),
    run: (sql, ...params) => void db.prepare(sql).run(...params),
    close: () => void db.close(),
  };
}

export function migrate(file: string): void {
  const db = new Database(file);
  const migrations = resolve(ROOT, 'prisma/migrations');
  for (const entry of readdirSync(migrations, { withFileTypes: true })) {
    if (entry.isDirectory()) db.exec(readFileSync(join(migrations, entry.name, 'migration.sql'), 'utf8'));
  }
  db.close();
}

/** O que fica fora da pasta do teste. O arquivo do SQLite é apagado com ela. */
export function dropDatabase(_file: string): void {
  // Nada a fazer aqui.
}
