import type { IncomingHttpHeaders } from 'node:http';
import { isIPv6 } from 'node:net';

/**
 * Quem conta como um só nos limites. Uma casa com IPv6 recebe uma rede /64 inteira: sem agrupar, bastaria
 * trocar de endereço para nunca ser barrado. É o equivalente ao IPv4, em que a casa divide um endereço.
 */
function limitKey(address: string): string {
  if (!isIPv6(address)) return address;
  // O sistema entrega IPv4 assim quando escuta nos dois. Agrupar juntaria todo mundo que usa IPv4.
  const mapped = /^::ffff:([\d.]+)$/i.exec(address);
  if (mapped) return mapped[1]!;

  // A URL escreve o endereço sempre do mesmo jeito. O que vem depois de "%" é a placa de rede.
  const [start = '', end] = new URL(`http://[${address.split('%')[0]}]`).hostname.slice(1, -1).split('::');
  const groups = start.split(':').filter(Boolean);
  if (end !== undefined) {
    const tail = end.split(':').filter(Boolean);
    while (groups.length + tail.length < 8) groups.push('0');
    groups.push(...tail);
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/**
 * Endereço de quem conecta, para os limites. Atrás de um proxy confiável vale o último item de
 * X-Forwarded-For, que o próprio proxy acrescentou; os anteriores podem ter sido inventados.
 */
export function clientAddress(headers: IncomingHttpHeaders, remoteAddress: string | undefined, trustProxy: boolean): string {
  const forwarded = headers['x-forwarded-for'];
  if (trustProxy && typeof forwarded === 'string') return limitKey(forwarded.split(',').at(-1)!.trim());
  return limitKey(remoteAddress ?? '');
}
