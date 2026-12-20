import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

/** Raiz do repositório, tanto a partir de src/ (tsx) quanto de dist/ (build). */
export const ROOT = resolve(import.meta.dirname, '../../..');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65_535).default(3001),
  HOST: z.string().default(''),
  DATABASE_URL: z.string().startsWith('file:').default('file:./data/rota.db'),
  ALLOWED_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  ABANDON_GRACE_MS: z.coerce.number().int().min(0).default(180_000),
  HOST_GRACE_MS: z.coerce.number().int().min(0).default(20_000),
  ROOM_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_FACTOR: z.coerce.number().min(1).default(1),
});

export interface ServerConfig {
  port: number;
  /** Endereço em que o servidor escuta. Vazio = todos, para aceitar aparelhos da rede local. */
  host: string;
  databaseFile: string;
  allowedOrigins: string[];
  trustProxy: boolean;
  abandonGraceMs: number;
  hostGraceMs: number;
  roomRetentionDays: number;
  /** Afrouxa os limites de frequência nos testes automatizados. */
  rateLimitFactor: number;
}

export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const parsed = envSchema.parse(env);
  const databaseFile = resolve(ROOT, parsed.DATABASE_URL.replace(/^file:/, ''));
  mkdirSync(dirname(databaseFile), { recursive: true });
  return {
    port: parsed.PORT,
    host: parsed.HOST,
    databaseFile,
    allowedOrigins: parsed.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
    trustProxy: parsed.TRUST_PROXY === 'true',
    abandonGraceMs: parsed.ABANDON_GRACE_MS,
    hostGraceMs: parsed.HOST_GRACE_MS,
    roomRetentionDays: parsed.ROOM_RETENTION_DAYS,
    rateLimitFactor: parsed.RATE_LIMIT_FACTOR,
  };
}
