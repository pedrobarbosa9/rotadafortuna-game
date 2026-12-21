import type { ErrorRequestHandler, RequestHandler } from 'express';
import { logError } from '../services/log';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  // O React escreve posições e cores em atributos style.
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' ws: wss:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
].join('; ');

export const securityHeaders: RequestHandler = (_request, response, next) => {
  response.set({
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
    // O código da sala está na URL: não vai em pedido nenhum, nem para o próprio servidor ou o proxy registrarem.
    'Referrer-Policy': 'no-referrer',
  });
  next();
};

/** Sem isto o Express devolve a pilha de erro ao navegador fora do modo de produção. */
export const plainErrors: ErrorRequestHandler = (error: { status?: number }, _request, response, _next) => {
  const status = error.status ?? 500;
  if (status >= 500) logError('http', error);
  response.status(status).type('text/plain').send(status === 404 ? 'Não encontrado' : 'Erro no servidor');
};
