import { resolve } from 'node:path';

/** O que os scripts de operação dividem. Rodam sem compilação, com o jogo instalado e nada mais. */
export const ROOT = resolve(import.meta.dirname, '..');

try {
  process.loadEnvFile(resolve(ROOT, '.env'));
} catch {
  // O .env é opcional: valem os mesmos padrões do servidor.
}

export const DATABASE = resolve(ROOT, (process.env.DATABASE_URL ?? 'file:./data/rota.db').replace(/^file:/, ''));

/** Hora local para nome de arquivo, com "-" no lugar de ":", que o Windows não aceita. */
export const stamp = () => new Date().toLocaleString('sv-SE').replace(' ', '_').replaceAll(':', '-');

/** Um registro no formato que o servidor usa, para o log inteiro ser lido do mesmo jeito. */
export function logLine(level, message, detail) {
  if (process.env.LOG_FORMAT === 'json') {
    return JSON.stringify({ time: new Date().toISOString(), level, area: 'operação', message, detail });
  }
  return [level === 'error' ? `[operação] ${message}` : message, detail].filter(Boolean).join('\n');
}

export function fail(message, detail) {
  console.error(logLine('error', message, detail));
  process.exit(1);
}
