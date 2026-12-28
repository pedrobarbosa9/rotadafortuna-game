import type { IncomingHttpHeaders } from 'node:http';
import { BlockList, isIP, isIPv6 } from 'node:net';

/** Onde um proxy de quem hospeda pode estar: nesta máquina ou na rede dela. */
const nearby = new BlockList();
for (const [network, prefix] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) nearby.addSubnet(network, prefix);
for (const [network, prefix] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) nearby.addSubnet(network, prefix, 'ipv6');

/** O sistema entrega IPv4 assim quando escuta nos dois. */
const withoutMapping = (address: string): string => /^::ffff:([\d.]+)$/i.exec(address)?.[1] ?? address;

function isNearby(remoteAddress: string): boolean {
  const address = withoutMapping(remoteAddress.split('%')[0]!);
  const version = isIP(address);
  return version !== 0 && nearby.check(address, version === 6 ? 'ipv6' : 'ipv4');
}

/** Há proxies que escrevem a porta junto, e ela muda a cada conexão: cada uma contaria como outra pessoa. */
const withoutPort = (text: string): string => /^\[(.+)\](?::\d+)?$/.exec(text)?.[1] ?? /^([\d.]+):\d+$/.exec(text)?.[1] ?? text;

/**
 * Quem conta como um só nos limites. Uma casa com IPv6 recebe uma rede /64 inteira: sem agrupar, bastaria
 * trocar de endereço para nunca ser barrado. É o equivalente ao IPv4, em que a casa divide um endereço.
 */
function limitKey(address: string): string {
  // Agrupar um IPv4 escrito como IPv6 juntaria todo mundo que usa IPv4.
  const plain = withoutMapping(address);
  if (!isIPv6(plain)) return plain;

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
 * X-Forwarded-For, que o próprio proxy acrescentou; os anteriores podem ter sido inventados. Quem chega direto da
 * internet não é o proxy, e o cabeçalho dele não vale nada: valeria um endereço novo a cada tentativa de senha.
 */
export function clientAddress(headers: IncomingHttpHeaders, remoteAddress: string | undefined, trustProxy: boolean): string {
  const forwarded = headers['x-forwarded-for'];
  if (trustProxy && typeof forwarded === 'string' && isNearby(remoteAddress ?? '')) {
    const address = withoutPort(forwarded.split(',').at(-1)!.trim());
    if (isIP(address)) return limitKey(address);
  }
  return limitKey(remoteAddress ?? '');
}
