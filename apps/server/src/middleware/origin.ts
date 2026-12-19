import type { IncomingMessage } from 'node:http';

/**
 * Navegadores sempre enviam Origin ao abrir um WebSocket. Aceitamos a própria página e as
 * origens configuradas. Clientes sem Origin não são navegadores, então não há sessão alheia a proteger.
 */
export function isOriginAllowed(request: IncomingMessage, allowedOrigins: readonly string[]): boolean {
  const { origin, host } = request.headers;
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
