import { BRAND } from '@rota/shared';
import type { RequestHandler } from 'express';
import { logError } from '../services/log';

const CHECK_TIMEOUT_MS = 2_000;

async function withTimeout(task: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_done, fail) => {
    timer = setTimeout(() => fail(new Error('O banco não respondeu a tempo.')), CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([task, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Responde 200 só se o banco também responder. O motivo da falha vai para o log uma vez por queda:
 * quem monitora pergunta a cada poucos segundos, e a resposta é pública.
 */
export function healthCheck(ping: () => Promise<void>): RequestHandler {
  let wasHealthy = true;
  return async (_request, response) => {
    let ok = true;
    try {
      await withTimeout(ping());
    } catch (error) {
      ok = false;
      if (wasHealthy) logError('saúde', error);
    }
    wasHealthy = ok;
    response
      .status(ok ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ ok, name: BRAND.name, version: BRAND.version });
  };
}
