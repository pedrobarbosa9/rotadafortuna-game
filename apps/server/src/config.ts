import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ROOM_RETENTION_DAYS } from '@rota/shared';
import { z } from 'zod';
import type { LogFormat } from './services/log';
import type { PushKeys } from './services/push';

/** Raiz do repositório, tanto a partir de src/ (tsx) quanto de dist/ (build). */
export const ROOT = resolve(import.meta.dirname, '../../..');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65_535).default(3001),
  HOST: z.string().default(''),
  DATABASE_URL: z.string().startsWith('file:').default('file:./data/rota.db'),
  ALLOWED_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  ABANDON_GRACE_MS: z.coerce.number().int().min(0).default(180_000),
  IDLE_GRACE_MS: z.coerce.number().int().min(0).default(180_000),
  HOST_GRACE_MS: z.coerce.number().int().min(0).default(20_000),
  ROOM_RETENTION_DAYS: z.coerce.number().int().min(1).default(ROOM_RETENTION_DAYS),
  RATE_LIMIT_FACTOR: z.coerce.number().min(1).default(1),
  MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).default(60),
  MAX_LOADED_ROOMS: z.coerce.number().int().min(1).default(200),
  METRICS_TOKEN: z.union([z.literal(''), z.string().min(24, 'METRICS_TOKEN precisa de ao menos 24 caracteres.')]).default(''),
  LOG_FORMAT: z.enum(['text', 'json']).default('text'),
  SECURITY_CONTACT: z.union([z.literal(''), z.string().regex(/^(https:\/\/|mailto:|tel:)[^\s]+$/, 'SECURITY_CONTACT começa com https://, mailto: ou tel:.')]).default(''),
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  VAPID_SUBJECT: z.union([z.literal(''), z.string().regex(/^(https:\/\/|mailto:)./, 'VAPID_SUBJECT começa com https:// ou mailto:.')]).default(''),
}).refine(
  (env) => new Set([env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT].map((value) => value === '')).size === 1,
  'Para enviar avisos, preencha VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT. Para não enviar, deixe as três vazias.',
);

export interface ServerConfig {
  port: number;
  /** Endereço em que o servidor escuta. Vazio = todos, para aceitar aparelhos da rede local. */
  host: string;
  databaseFile: string;
  allowedOrigins: string[];
  trustProxy: boolean;
  abandonGraceMs: number;
  /** Quanto a mesa espera por alguém conectado que não age, até poder seguir sem a pessoa. */
  idleGraceMs: number;
  hostGraceMs: number;
  roomRetentionDays: number;
  /** Afrouxa os limites de frequência nos testes automatizados. */
  rateLimitFactor: number;
  /** Abas abertas ao mesmo tempo por endereço. Uma casa ou escola inteira pode dividir um só. */
  maxConnectionsPerIp: number;
  /** Salas na memória antes de soltar as vazias usadas há mais tempo. */
  maxLoadedRooms: number;
  /** Exigido em /metrics. Nulo = só esta máquina consulta. */
  metricsToken: string | null;
  logFormat: LogFormat;
  /** O que /.well-known/security.txt publica. Nulo = o endereço não existe. */
  securityContact: string | null;
  /** Avisos fora da tela. Nulo = este servidor não os envia, e a interface não os oferece. */
  pushKeys: PushKeys | null;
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
    idleGraceMs: parsed.IDLE_GRACE_MS,
    hostGraceMs: parsed.HOST_GRACE_MS,
    roomRetentionDays: parsed.ROOM_RETENTION_DAYS,
    rateLimitFactor: parsed.RATE_LIMIT_FACTOR,
    maxConnectionsPerIp: parsed.MAX_CONNECTIONS_PER_IP,
    maxLoadedRooms: parsed.MAX_LOADED_ROOMS,
    metricsToken: parsed.METRICS_TOKEN || null,
    logFormat: parsed.LOG_FORMAT,
    securityContact: parsed.SECURITY_CONTACT || null,
    pushKeys: parsed.VAPID_PUBLIC_KEY
      ? { publicKey: parsed.VAPID_PUBLIC_KEY, privateKey: parsed.VAPID_PRIVATE_KEY, subject: parsed.VAPID_SUBJECT }
      : null,
  };
}
