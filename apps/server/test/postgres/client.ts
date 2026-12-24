import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Database } from '../../src/database/client';
import { DATABASE_URL, GENERATED, schemaFor } from './place';

/** Toma o lugar de `src/database/client.ts` quando os testes rodam contra o PostgreSQL. */
export async function connectDatabase(file: string): Promise<Database> {
  const module = (await import(pathToFileURL(resolve(GENERATED, 'client/client.ts')).href)) as {
    PrismaClient: new (options: { adapter: PrismaPg }) => Database;
  };
  return new module.PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }, { schema: schemaFor(file) }) });
}

/** Só o SQLite guarda ao lado do banco o que já foi apagado. */
export const emptyWriteAheadLog = (): Promise<boolean> => Promise.resolve(true);
