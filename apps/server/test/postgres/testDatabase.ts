import { readFileSync } from 'node:fs';
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';
import type { TestDatabase } from '../testDatabase';
import { DATABASE_URL, TABLES, schemaFor } from './place';

/** Toma o lugar de `../testDatabase.ts` quando os testes rodam contra o PostgreSQL. */

export const IS_SQLITE: boolean = false;

interface Reply {
  rows?: Record<string, unknown>[];
  error?: string;
}

/** Os testes consultam o banco sem `await`. O driver do PostgreSQL só sabe esperar, então quem espera é outra thread. */
class SyncConnection {
  private readonly signal = new Int32Array(new SharedArrayBuffer(4));
  private readonly channel = new MessageChannel();
  private readonly worker = new Worker(new URL('./worker.mjs', import.meta.url), {
    workerData: { url: DATABASE_URL, signal: this.signal, port: this.channel.port2 },
    transferList: [this.channel.port2],
  });

  constructor() {
    this.worker.unref();
    this.channel.port1.unref();
  }

  query(schema: string, sql: string, params: unknown[] = []): Record<string, unknown>[] {
    Atomics.store(this.signal, 0, 0);
    this.channel.port1.postMessage({ schema, sql, params });
    if (Atomics.wait(this.signal, 0, 0, 20_000) === 'timed-out') throw new Error('O PostgreSQL não respondeu em 20 segundos.');
    const { message } = receiveMessageOnPort(this.channel.port1) as { message: Reply };
    if (message.error) throw new Error(`${message.error}\n${sql}`);
    return message.rows ?? [];
  }
}

let shared: SyncConnection | undefined;
const connection = (): SyncConnection => (shared ??= new SyncConnection());

/** `?` vira `$1`, e os nomes com maiúsculas e minúsculas ganham aspas: sem elas o PostgreSQL procuraria "game". */
function translate(sql: string): string {
  let count = 0;
  return sql
    .replaceAll('?', () => `$${(count += 1)}`)
    .replace(/\b(?=\w*[a-z])(?=\w*[A-Z])[A-Za-z]+\b/g, '"$&"');
}

export function openDatabase(file: string): TestDatabase {
  const schema = schemaFor(file);
  const query = (sql: string, params: unknown[]) => connection().query(schema, translate(sql), params);
  return {
    get: (sql, ...params) => query(sql, params)[0],
    all: (sql, ...params) => query(sql, params),
    run: (sql, ...params) => void query(sql, params),
    close: () => undefined,
  };
}

/** Cada servidor de teste tem o seu esquema, como teria o seu arquivo. */
export function migrate(file: string): void {
  connection().query('public', `CREATE SCHEMA "${schemaFor(file)}"`);
  connection().query(schemaFor(file), readFileSync(TABLES, 'utf8'));
}

export function dropDatabase(file: string): void {
  connection().query('public', `DROP SCHEMA IF EXISTS "${schemaFor(file)}" CASCADE`);
}
