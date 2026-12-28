import { get } from 'node:http';
import type { GameEvent } from '@rota/shared';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { formatLog, setLogFormat } from '../src/services/log';
import { hashToken, newToken } from '../src/services/identity';
import { TestServer, inSync, settingsWith, startTable, until } from './harness';

let server: TestServer;
const errors: string[] = [];
beforeEach(() => {
  errors.length = 0;
  vi.spyOn(console, 'error').mockImplementation((line: string) => void errors.push(line));
});
afterEach(async () => {
  setLogFormat('text');
  vi.restoreAllMocks();
  await server?.stop();
});

describe('cabeçalhos e robôs', () => {
  const visit = (path: string): Promise<Response> => fetch(`http://localhost:${server.port}${path}`);

  it('toda resposta traz a política de segurança, e só os endereços de convite pedem para não ser indexados', async () => {
    server = await new TestServer().start();
    for (const path of ['/', '/sala/ABC234', '/entrar', '/api/health', '/robots.txt']) {
      const { headers } = await visit(path);
      const policy = headers.get('content-security-policy')!.split('; ');
      expect(policy).toEqual(
        expect.arrayContaining(["default-src 'self'", "script-src 'self'", "font-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'"]),
      );
      expect(policy.filter((rule) => /unsafe-eval|script-src.*unsafe|\*/.test(rule))).toEqual([]);
      // Só o próprio servidor, e nunca `ws:` inteiro.
      expect(policy).toContain(`connect-src 'self' ws://localhost:${server.port} wss://localhost:${server.port}`);
      expect(policy).toContain("form-action 'none'");
      expect(headers.get('cross-origin-opener-policy')).toBe('same-origin');
      expect(headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
      expect(headers.get('x-content-type-options')).toBe('nosniff');
      expect(headers.get('referrer-policy')).toBe('no-referrer');
      expect(headers.get('x-powered-by')).toBeNull();
      expect(headers.get('x-robots-tag')).toBe(/sala|entrar/.test(path) ? 'noindex' : null);
    }
  });

  it('um Host inventado não entra na política', async () => {
    server = await new TestServer().start();
    const policyFor = (host: string): Promise<string> =>
      new Promise((done, fail) => {
        get({ host: '127.0.0.1', port: server.port, path: '/robots.txt', headers: { host } }, (response) => {
          response.resume();
          done(String(response.headers['content-security-policy']));
        }).on('error', fail);
      });
    for (const host of ["x; script-src *", 'x *', "x 'unsafe-inline'", '*']) expect(await policyFor(host)).toMatch(/connect-src 'self'$/);
    expect(await policyFor('[::1]:3001')).toMatch(/connect-src 'self' ws:\/\/\[::1\]:3001 wss:\/\/\[::1\]:3001$/);
  });

  it('a biblioteca da conexão não publica o cliente dela', async () => {
    server = await new TestServer().start();
    // Sem ele, o endereço é só mais um pedido de conexão malfeito.
    expect((await visit('/socket.io/socket.io.js')).headers.get('content-type')).not.toContain('javascript');
  });

  it('um endereço que não existe também responde pelo jogo, com a mesma política', async () => {
    server = await new TestServer().start();
    const missing = await fetch(`http://localhost:${server.port}/nada`, { method: 'POST' });
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('Não encontrado');
    expect(missing.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('robots.txt deixa os convites de fora', async () => {
    server = await new TestServer().start();
    const response = await visit('/robots.txt');
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(await response.text()).toBe('User-agent: *\nDisallow: /sala/\nDisallow: /entrar\n');
  });

  it('security.txt só existe se quem hospeda escolher um contato', async () => {
    server = await new TestServer().start();
    expect((await visit('/.well-known/security.txt')).status).toBe(404);
    await server.stop();

    server = await new TestServer({ securityContact: 'https://jogo.example/contato' }).start();
    const response = await visit('/.well-known/security.txt');
    expect(response.headers.get('content-type')).toContain('text/plain');
    const lines = Object.fromEntries((await response.text()).trim().split('\n').map((line) => line.split(/: (.*)/)));
    expect(lines.Contact).toBe('https://jogo.example/contato');
    // A norma pede uma validade no futuro, de até um ano.
    const days = (Date.parse(lines.Expires!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(90);
    expect(days).toBeLessThan(365);
  });

  it('o contato de segurança precisa ser um endereço que alguém consiga abrir', () => {
    expect(loadConfig({}).securityContact).toBeNull();
    expect(loadConfig({ SECURITY_CONTACT: '' }).securityContact).toBeNull();
    expect(loadConfig({ SECURITY_CONTACT: 'mailto:seguranca@jogo.example' }).securityContact).toBe('mailto:seguranca@jogo.example');
    expect(() => loadConfig({ SECURITY_CONTACT: 'fale comigo' })).toThrow();
    // Uma quebra de linha acrescentaria um campo que ninguém escolheu.
    expect(() => loadConfig({ SECURITY_CONTACT: 'https://jogo.example\nPolicy: https://outro.example' })).toThrow();
  });
});

describe('métricas', () => {
  /** Com `fetch` não dá para mandar outro Host. */
  const scrape = (headers: Record<string, string> = {}): Promise<{ status: number; body: string }> =>
    new Promise((done, fail) => {
      get({ host: '127.0.0.1', port: server.port, path: '/metrics', headers }, (response) => {
        let body = '';
        response.on('data', (chunk: Buffer) => (body += chunk.toString()));
        response.on('end', () => done({ status: response.statusCode!, body }));
      }).on('error', fail);
    });
  const read = async (name: string): Promise<number | undefined> => {
    const { body } = await scrape();
    const line = body.split('\n').find((text) => text.startsWith(`${name} `));
    return line === undefined ? undefined : Number(line.split(' ').at(-1));
  };

  it('contam o que acontece na mesa, sem dizer que mesa é nem quem joga', async () => {
    server = await new TestServer({ abandonGraceMs: 0 }).start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia'], settingsWith({ auctionOnDecline: true }));
    const [ana, bia] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    await ana.act({ type: 'DECLINE_PURCHASE' });
    expect(await read('rota_auctions_active')).toBe(1);
    server.database.failNext('saveTransition');
    expect(await ana.refused('game:action', ana.command({ type: 'PASS_BID' }))).toBe('INTERNAL');
    // Uma jogada recusada pelas regras não é uma ação executada.
    expect(await ana.refused('game:action', ana.command({ type: 'END_TURN' }))).toBe('RULE');
    await fetch(`http://localhost:${server.port}/api/client-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'a', stack: '' }),
    });
    bia.socket.disconnect();
    const back = await server.client();
    await back.resume(code, bia.token);

    const { status, body } = await scrape();
    expect(status).toBe(200);
    expect(body).toContain('rota_actions_total{type="ROLL"} 1');
    expect(body).toContain('rota_actions_total{type="DECLINE_PURCHASE"} 1');
    expect(body).toContain('rota_action_duration_seconds_count{type="ROLL"} 1');
    expect(body).not.toMatch(/rota_actions_total\{type="(PASS_BID|END_TURN)"\}/);
    const values: Record<string, number> = {
      rota_db_commit_failures_total: 1,
      rota_client_errors_total: 1,
      rota_reconnects_total: 1,
      rota_sockets_connected: 2,
      rota_rooms_active: 1,
      rota_rooms_loaded: 1,
      rota_auctions_active: 1,
      rota_trades_pending: 0,
      rota_clock_retries_total: 0,
      rota_slow_connections_total: 0,
      rota_flooding_connections_total: 0,
      rota_clock_gap_seconds_count: 0,
    };
    for (const [name, value] of Object.entries(values)) expect([name, await read(name)]).toEqual([name, value]);
    expect(await read('rota_db_commit_duration_seconds_count')).toBeGreaterThanOrEqual(3);
    for (const secret of [code, 'Ana', 'Bia', ana.playerId, ana.game!.id, ana.token]) expect(body).not.toContain(secret);
  });

  it('sem token, só esta máquina consulta: o que passa por um proxy ou túnel recebe 404', async () => {
    server = await new TestServer().start();
    expect((await scrape()).status).toBe(200);
    expect((await scrape({ Host: 'localhost:3001' })).status).toBe(200);
    // O Cloudflare Tunnel e o nginx chegam pelo endereço local, e o que os denuncia são estes cabeçalhos.
    const refused: Record<string, string>[] = [
      { Host: 'jogo.example' },
      { 'CF-Connecting-IP': '203.0.113.1' },
      { 'X-Forwarded-For': '127.0.0.1' },
      { 'X-Real-IP': '127.0.0.1' },
      { Forwarded: 'for=127.0.0.1' },
    ];
    for (const headers of refused) {
      const { status, body } = await scrape(headers);
      expect([headers, status]).toEqual([headers, 404]);
      expect(body).not.toContain('rota_');
    }
  });

  it('com token, exige-o de todos, inclusive desta máquina', async () => {
    const metricsToken = 'um-token-de-teste-bem-comprido';
    server = await new TestServer({ metricsToken }).start();
    expect((await scrape()).status).toBe(404);
    expect((await scrape({ Authorization: 'Bearer outro' })).status).toBe(404);
    expect((await scrape({ Authorization: metricsToken })).status).toBe(404);
    const allowed = await scrape({ Authorization: `Bearer ${metricsToken}`, Host: 'jogo.example', 'X-Forwarded-For': '203.0.113.1' });
    expect(allowed.status).toBe(200);
    expect(allowed.body).toContain('rota_rooms_loaded 0');
    expect(() => loadConfig({ METRICS_TOKEN: 'curto' })).toThrow(/24 caracteres/);
    expect(loadConfig({ METRICS_TOKEN: '' }).metricsToken).toBeNull();
  });
});

describe('salas na memória', () => {
  it('passando do limite, solta a vazia usada há mais tempo, e ela volta do banco como estava', async () => {
    server = await new TestServer({ maxLoadedRooms: 2 }).start();
    const loaded = async (): Promise<string> =>
      (await (await fetch(`http://127.0.0.1:${server.port}/metrics`)).text()).match(/^rota_rooms_loaded (\d+)/m)![1]!;
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [ana, bia] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await ana.act({ type: 'ROLL' });
    await ana.act({ type: 'BUY' });
    await inSync(ana, bia);
    const { properties, players } = ana.game!;
    // Com gente dentro, ninguém é solto, mesmo acima do limite.
    const others = [await server.client(), await server.client()];
    for (const [i, other] of others.entries()) await other.create(`Anfitrião ${i}`);
    expect(await loaded()).toBe('3');

    ana.socket.disconnect();
    bia.socket.disconnect();
    await until(() => server.connectedMembers() === 2);
    await (await server.client()).create('Zeca');
    await vi.waitFor(async () => expect(await loaded()).toBe('3'));

    const back = await server.client();
    await back.resume(code, ana.token);
    expect(back.game).toMatchObject({ properties, players });
    const again = await server.client();
    await again.resume(code, bia.token);
    await back.act({ type: 'END_TURN' });
    await inSync(back, again);
    expect(server.audit()).toEqual([]);
  });
});

describe('aviso de tela quebrada', () => {
  const report = (body: unknown, headers: Record<string, string> = {}): Promise<number> =>
    fetch(`http://localhost:${server.port}/api/client-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }).then((response) => response.status);

  it('vai para o log em uma linha, sem token e sem deixar forjar outro registro', async () => {
    server = await new TestServer().start();
    const token = newToken();
    const message = 'Cannot read properties of undefined';
    expect(await report({ message, stack: `TypeError: ${message} ${token}\n    at Board (/assets/index.js:1:2)\u001b[2J\n[servidor] falso` })).toBe(204);
    // O Safari não repete a mensagem na pilha.
    expect(await report({ message, stack: 'Board@/assets/index.js:1:2' })).toBe(204);
    expect(errors).toEqual([
      `[tela] TypeError: ${message} [oculto] | at Board (/assets/index.js:1:2) | [2J | [servidor] falso`,
      `[tela] ${message} | Board@/assets/index.js:1:2`,
    ]);
  });

  it('não deixa passar o código da sala, que é o convite, nem consultas de endereço', async () => {
    server = await new TestServer().start();
    const message = 'Falha em https://jogo.example/sala/abc234?token=segredo#x com ABC234';
    expect(await report({ message, stack: 'at Board (https://jogo.example/assets/index-Bx3kQ2aZ.js?v=1:10:20) sala=XYZ789' })).toBe(204);
    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toMatch(/abc234|xyz789|segredo/i);
    expect(errors[0]).toContain('https://jogo.example/sala/[oculto]');
    expect(errors[0]).toContain('/assets/index-Bx3kQ2aZ.js');
  });

  it('recusa o que não é um aviso, sem registrar nada', async () => {
    server = await new TestServer().start();
    expect(await report({ message: 'a' })).toBe(400);
    expect(await report({ message: 'a', stack: '', sala: 'ABCDEF' })).toBe(400);
    expect(await report({ message: 'a'.repeat(301), stack: '' })).toBe(400);
    expect(await report('{')).toBe(400);
    expect(await report({ message: 'a', stack: 'a'.repeat(50_000) })).toBe(413);
    expect(await report({ message: 'a', stack: '' }, { Origin: 'https://outro.example' })).toBe(403);
    expect(errors).toEqual([]);
  });

  it('não deixa ninguém encher o log, nem de um endereço nem de vários', async () => {
    server = await new TestServer({ rateLimitFactor: 1, trustProxy: true }).start();
    const from = (address: string): Promise<number> => report({ message: 'a', stack: '' }, { 'X-Forwarded-For': address });
    const same = [];
    for (let i = 0; i < 5; i++) same.push(await from('203.0.113.1'));
    expect(same).toEqual([204, 204, 204, 429, 429]);
    const many = [];
    for (let i = 0; i < 40; i++) many.push(await from(`198.51.100.${i}`));
    expect(many.filter((status) => status === 204)).toHaveLength(27);
    expect(errors).toHaveLength(30);
  });
});

describe('registro de erros', () => {
  it('em JSON é uma linha por registro, com o contexto', () => {
    const line = formatLog(
      'json',
      { level: 'error', area: 'erro interno', message: 'quebrou', detail: 'linha 1\nlinha 2', room: 'id-da-sala', event: 'game:action' },
      new Date('2026-12-20T10:00:00Z'),
    );
    expect(line).not.toContain('\n');
    expect(JSON.parse(line)).toEqual({
      time: '2026-12-20T10:00:00.000Z',
      level: 'error',
      area: 'erro interno',
      message: 'quebrou',
      detail: 'linha 1\nlinha 2',
      room: 'id-da-sala',
      event: 'game:action',
    });
  });

  it.each(['text', 'json'] as const)('em %s troca os apelidos da mesa, e só palavras inteiras', (format) => {
    const names = ['Ana', 'Ana Maria', 'Zé "Bigode"', 'C++ (1)', 'servidor'];
    const detail = 'Invalid `create()`: { name: "Ana Maria", other: "Ana" } Anaconda banana {"name":"Zé \\"Bigode\\""} C++ (1) SetFé';
    const line = formatLog(format, { level: 'error', area: 'erro interno', message: 'Ana falhou', detail, names });
    const text = format === 'json' ? (JSON.parse(line) as { detail: string }).detail : line;
    expect(text).toContain('{ name: "[jogador 2]", other: "[jogador 1]" } Anaconda banana {"name":"[jogador 3]"} [jogador 4] SetFé');
    expect(line).not.toMatch(/Maria|Bigode|names/);
    if (format === 'json') expect(JSON.parse(line)).toMatchObject({ message: '[jogador 1] falhou', area: 'erro interno' });
  });

  it('o apelido de quem está na mesa ou tentando entrar não chega ao log', async () => {
    server = await new TestServer().start();
    const [ana, bia] = [await server.client(), await server.client()];
    server.database.failNext('saveRoom', 'dados recusados: { name: "Joaquina" }');
    expect((await ana.send('room:create', { name: 'Joaquina' })).ok).toBe(false);
    const code = await ana.create('Joaquina');
    server.database.failNext('saveRoom', 'dados recusados: [{ name: "Joaquina" }, { name: "Serafim" }]');
    expect((await bia.send('room:join', { code, name: 'Serafim' })).ok).toBe(false);
    expect(errors).toHaveLength(2);
    expect(errors.join()).not.toMatch(/Joaquina|Serafim/);
    expect(errors[1]).toContain('[{ name: "[jogador 1]" }, { name: "[jogador 2]" }]');
  });

  it.each(['text', 'json'] as const)('em %s nunca mostra token nem hash, mesmo dentro da mensagem do banco', (format) => {
    for (let i = 0; i < 200; i++) {
      const token = newToken();
      const hash = hashToken(token);
      const detail = `Invalid invocation:\n${token}\n{ tokenHash: "${hash}" }\n\t${hash}`;
      const line = formatLog(format, { level: 'error', area: 'erro interno', message: token, detail });
      expect(line).not.toContain(token);
      expect(line).not.toContain(hash);
      expect(line).toContain('[oculto]');
    }
  });

  it.each(['text', 'json'] as const)('em %s o erro interno diz a sala e o evento, mas não o código dela, que é o convite, e o jogador só vê a mensagem pronta', async (format) => {
    server = await new TestServer().start();
    setLogFormat(format);
    const [ana, bia] = [await server.client(), await server.client()];
    const code = await ana.create('Ana');
    // Um defeito que carrega o token na mensagem, como o Prisma faz ao recusar dados.
    server.database.failNext('saveRoom', `dados recusados: ${ana.token}`);
    const ack = await bia.send<GameEvent[]>('room:join', { code, name: 'Bia' });
    expect(ack).toEqual({ ok: false, error: { code: 'INTERNAL', message: expect.stringContaining('Algo falhou no servidor') } });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('erro interno');
    const db = new Database(server.databaseFile, { readonly: true });
    const room = db.prepare('SELECT id FROM Room').pluck().get() as string;
    db.close();
    expect(errors[0]).toContain(room);
    expect(errors[0]).not.toContain(code);
    expect(errors[0]).toContain('room:join');
    expect(errors[0]).not.toContain(ana.token);
    if (format === 'json') expect(JSON.parse(errors[0]!)).toMatchObject({ level: 'error', area: 'erro interno', room });
    else expect(errors[0]).toMatch(/^\[erro interno\]/);
  });
});
