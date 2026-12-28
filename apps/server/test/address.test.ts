import { describe, expect, it } from 'vitest';
import { clientAddress } from '../src/middleware/address';

const direct = (address: string | undefined): string => clientAddress({}, address, false);
const proxied = (forwarded: string): string => clientAddress({ 'x-forwarded-for': forwarded }, '127.0.0.1', true);

describe('endereço de quem conecta', () => {
  it('atrás da Cloudflare, vale o IP que ela acrescentou no fim, e não o que o visitante inventou', () => {
    expect(proxied('203.0.113.1,198.51.100.10')).toBe('198.51.100.10');
    expect(proxied('10.0.0.1, 203.0.113.2,198.51.100.10')).toBe('198.51.100.10');
    expect(proxied('2001:db8:9:9::1,198.51.100.10')).toBe('198.51.100.10');
  });

  it('a porta que alguns proxies escrevem junto não faz de cada conexão outra pessoa', () => {
    expect(proxied('198.51.100.10:5678')).toBe('198.51.100.10');
    expect(proxied('[2001:db8:1:2::1]:443')).toBe(proxied('2001:db8:1:2::1'));
  });

  it('quem chega direto da internet não é o proxy: o cabeçalho dele não vale nada', () => {
    const from = (peer: string): string => clientAddress({ 'x-forwarded-for': '203.0.113.1' }, peer, true);
    for (const stranger of ['198.51.100.10', '::ffff:198.51.100.10', '172.32.0.1', '11.0.0.1']) expect(from(stranger)).toBe(direct(stranger));
    expect(from('2001:db8:1:2::1')).toBe(direct('2001:db8:1:2::1'));
    for (const proxy of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.2', 'fd00::1', 'fe80::1%eth0']) expect(from(proxy)).toBe('203.0.113.1');
  });

  it('sem proxy confiável, ignora o cabeçalho', () => {
    expect(clientAddress({ 'x-forwarded-for': '203.0.113.1' }, '198.51.100.10', false)).toBe('198.51.100.10');
  });

  it('trocar de endereço na mesma rede IPv6 não cria outra pessoa', () => {
    const home = proxied('2001:db8:1:2::1');
    for (const other of ['2001:db8:1:2::2', '2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:0DB8:0001:0002:0:0:0:3', '2001:db8:1:2::ffff:1.2.3.4']) {
      expect(proxied(other)).toBe(home);
      expect(direct(other)).toBe(home);
    }
  });

  it('redes IPv6 diferentes contam separado, onde quer que fique o "::"', () => {
    const networks = ['2001:db8:1:2::1', '2001:db8:1:3::1', '2001:db8:1::1', '2001:db8::1', '2001:db8::2:0:0:0:1', '2001:db8:0:0:1::', 'fe80::1%eth0', '::1'];
    // Só estas duas são a mesma rede, escrita de dois jeitos.
    expect(direct('2001:db8:0:0:1::')).toBe(direct('2001:db8::1'));
    expect(new Set(networks.map(direct)).size).toBe(networks.length - 1);
  });

  it('IPv4 nunca é agrupado, nem quando o sistema o entrega dentro de um IPv6', () => {
    expect(direct('::ffff:192.168.0.5')).toBe('192.168.0.5');
    expect(direct('::FFFF:192.168.0.6')).toBe('192.168.0.6');
    expect(direct('192.168.0.5')).not.toBe(direct('192.168.0.6'));
  });

  it('um valor que não é endereço não derruba o servidor', () => {
    // Sem um endereço de verdade, todos contam como um só: o do proxy.
    for (const odd of ['', 'unknown', 'a'.repeat(200), '1.2.3.4.5']) expect(proxied(odd)).toBe('127.0.0.1');
    expect(direct(undefined)).toBe('');
  });
});
