import type { IncomingHttpHeaders } from 'node:http';

/**
 * Endereço de quem conecta, para os limites. Atrás de um proxy confiável vale o último item de
 * X-Forwarded-For, que o próprio proxy acrescentou; os anteriores podem ter sido inventados.
 */
export function clientAddress(headers: IncomingHttpHeaders, remoteAddress: string | undefined, trustProxy: boolean): string {
  const forwarded = headers['x-forwarded-for'];
  if (trustProxy && typeof forwarded === 'string') return forwarded.split(',').at(-1)!.trim();
  return remoteAddress ?? '';
}
