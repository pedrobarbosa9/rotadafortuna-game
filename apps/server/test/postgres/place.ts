import { basename, dirname, resolve } from 'node:path';

/** Onde estão as peças que `setup.ts` gera e o banco que os testes usam. */
export const DATABASE_URL = process.env.TEST_POSTGRES_URL ?? '';
export const GENERATED = resolve(import.meta.dirname, 'generated');
export const TABLES = resolve(GENERATED, 'tables.sql');

/** Um servidor de teste é reconhecido pela pasta em que o arquivo dele ficaria. */
export const schemaFor = (file: string): string => basename(dirname(file)).toLowerCase().replace(/[^a-z0-9]/g, '_');
