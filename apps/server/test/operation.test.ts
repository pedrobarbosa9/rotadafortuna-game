import { type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { type Ack, type GameAction, type NewSession } from '@rota/shared';
import Database from 'better-sqlite3';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogFormat } from '../src/services/log';
import { newToken } from '../src/services/identity';
import { TestServer, inSync, pause, settingsWith, spawnServer, startTable, until } from './harness';
import { migrate } from './testDatabase';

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

const health = (): Promise<Response> => fetch(`http://localhost:${server.port}/api/health`);

describe('verificação de saúde', () => {
  it('responde 200 com o banco no ar', async () => {
    server = await new TestServer().start();
    const response = await health();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    // O código da sala está no endereço da página: não pode seguir em pedido nenhum.
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await response.json()).toMatchObject({ ok: true });
  });

  it('responde 503 se o banco falhar, sem dizer o motivo, e volta sozinha', async () => {
    server = await new TestServer().start();
    server.database.failNext('ping');
    server.database.failNext('ping');
    for (let i = 0; i < 2; i++) {
      const response = await health();
      expect(response.status).toBe(503);
      const body = await response.text();
      expect(JSON.parse(body)).toEqual({ ok: false, name: expect.any(String), version: expect.any(String) });
      expect(body).not.toContain('Falha simulada');
    }
    // O motivo vai para o log, uma vez por queda: monitores perguntam a cada poucos segundos.
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('[saúde]');
    expect((await health()).status).toBe(200);
  });

  it('responde 503 com o arquivo do banco travado por outro programa', async () => {
    server = await new TestServer().start();
    const db = new Database(server.databaseFile);
    db.exec('BEGIN EXCLUSIVE');
    try {
      expect((await health()).status).toBe(503);
    } finally {
      db.exec('ROLLBACK');
      db.close();
    }
    expect((await health()).status).toBe(200);
  }, 20_000);
});

describe('limite de conexões por endereço', () => {
  const handshake = (headers: Record<string, string> = {}): Promise<Response> =>
    fetch(`http://localhost:${server.port}/socket.io/?EIO=4&transport=polling`, { headers });

  it('recusa o excesso com uma explicação e aceita de novo quando alguém sai', async () => {
    server = await new TestServer({ maxConnectionsPerIp: 3 }).start();
    const [first] = [await server.client(), await server.client(), await server.client()];
    await expect(server.client()).rejects.toThrow();
    const refusal = await handshake();
    expect(refusal.status).toBe(403);
    expect(await refusal.json()).toMatchObject({ message: expect.stringContaining('conexões demais') });

    first!.socket.disconnect();
    await until(() => server.openConnections() === 2, 'conexão liberada');
    await expect(server.client()).resolves.toBeDefined();
    // Quem já estava dentro não percebe nada.
    expect(server.openConnections()).toBe(3);
  });

  it('conta também a conexão que nunca se apresenta', async () => {
    server = await new TestServer({ maxConnectionsPerIp: 2 }).start();
    expect((await handshake()).status).toBe(200);
    expect((await handshake()).status).toBe(200);
    expect((await handshake()).status).toBe(403);
  });

  it('atrás de um proxy confiável, separa pelo endereço que o proxy informou', async () => {
    server = await new TestServer({ maxConnectionsPerIp: 1, trustProxy: true }).start();
    expect((await handshake({ 'x-forwarded-for': '203.0.113.7' })).status).toBe(200);
    expect((await handshake({ 'x-forwarded-for': '203.0.113.8' })).status).toBe(200);
    expect((await handshake({ 'x-forwarded-for': '203.0.113.7' })).status).toBe(403);
    // Inventar um endereço na frente não ajuda: vale o último, que é o do proxy.
    expect((await handshake({ 'x-forwarded-for': '198.51.100.1, 203.0.113.7' })).status).toBe(403);
  });

  it('uma rede IPv6 inteira divide o mesmo limite', async () => {
    server = await new TestServer({ maxConnectionsPerIp: 1, trustProxy: true }).start();
    expect((await handshake({ 'x-forwarded-for': '2001:db8:1:2::1' })).status).toBe(200);
    expect((await handshake({ 'x-forwarded-for': '2001:db8:1:2::2' })).status).toBe(403);
    expect((await handshake({ 'x-forwarded-for': '2001:db8:1:3::1' })).status).toBe(200);
  });

  it('sem proxy confiável, ignora o cabeçalho', async () => {
    server = await new TestServer({ maxConnectionsPerIp: 1 }).start();
    expect((await handshake({ 'x-forwarded-for': '203.0.113.7' })).status).toBe(200);
    expect((await handshake({ 'x-forwarded-for': '203.0.113.8' })).status).toBe(403);
  });

  it('uma mesa de seis cabe com folga no valor padrão', async () => {
    server = await new TestServer().start();
    await startTable(server, ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi']);
    expect(server.openConnections()).toBe(6);
  });
});

describe('desligamento', () => {
  it('grava e responde as jogadas que já tinham chegado, mesmo com o banco lento', async () => {
    server = await new TestServer().start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await inSync(first, second);
    const offer = (cash: number): GameAction => ({
      type: 'PROPOSE_TRADE',
      toId: first.playerId,
      offer: { cash, propertyIds: [], cardIds: [] },
      request: { cash: 0, propertyIds: ['rio-vermelho'], cardIds: [] },
      acknowledgeMortgages: false,
    });
    // Compra parada na gravação e proposta atrás dela, na fila da mesma sala.
    const release = server.database.hold('saveTransition');
    const buying = first.send('game:action', first.command({ type: 'BUY' }));
    await first.refused('room:peek', { code: 'ZZZZZZ' });
    const proposing = second.send('game:action', second.command(offer(10_000)));
    await second.refused('room:peek', { code: 'ZZZZZZ' });

    let isClosed = false;
    const closing = server.close().then(() => (isClosed = true));
    // Chegou depois do pedido de desligar: fica sem resposta, e o navegador reenvia ao reconectar.
    const late = second.command(offer(20_000));
    second.socket.emit('game:action', late as never, () => undefined);
    await pause(60);
    expect(isClosed).toBe(false);
    release();
    expect(await buying).toMatchObject({ ok: true });
    expect(await proposing).toMatchObject({ ok: true });
    await closing;
    expect(server.savedGame().trades).toHaveLength(1);

    await server.start();
    const back = await server.client();
    await back.resume(code, second.token);
    expect(back.game!.properties['rio-vermelho']!.ownerId).toBe(first.playerId);
    await back.ok('game:action', late);
    expect(server.savedGame().trades).toHaveLength(2);
    expect(server.audit()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('fecha a porta, não deixa prazo para trás e pode ser pedido duas vezes', async () => {
    server = await new TestServer().start();
    const settings = settingsWith({ auctionOnDecline: true, timeLimitMinutes: 20 });
    const { seats } = await startTable(server, ['Ana', 'Bia'], settings);
    server.dice.next(3, 4);
    await seats[0]!.act({ type: 'ROLL' });
    await seats[0]!.act({ type: 'DECLINE_PURCHASE' });
    const { port } = server;
    await Promise.all([server.close(), server.close()]);
    await expect(fetch(`http://localhost:${port}/api/health`)).rejects.toThrow();
    const saved = server.savedGame();
    // Com todos fora, os relógios ficam parados no banco: o tempo fora do ar não é de ninguém.
    expect(saved.auction!.timer.runningSince).toBeNull();
    expect(saved.clock!.runningSince).toBeNull();
    await pause(100);
    expect(server.savedGame().version).toBe(saved.version);
    expect(errors).toEqual([]);
    await server.start();
  });

  it('não espera por aparelho que não responde: tela bloqueada, pedido pela metade ou conexão calada', async () => {
    server = await new TestServer().start();
    await startTable(server, ['Ana', 'Bia'], settingsWith({ auctionOnDecline: true, timeLimitMinutes: 20 }));
    const upgrade = [
      'GET /socket.io/?EIO=4&transport=websocket HTTP/1.1',
      'Host: jogo',
      'Connection: Upgrade',
      'Upgrade: websocket',
      'Sec-WebSocket-Version: 13',
      `Sec-WebSocket-Key: ${Buffer.alloc(16, 1).toString('base64')}`,
    ].join('\r\n');
    const stalled = await Promise.all(
      ['', 'GET / HTTP/1.1\r\nHost: jogo\r\n', `${upgrade}\r\n\r\n`].map(async (sent) => {
        const socket = connect(server.port, 'localhost');
        socket.on('error', () => undefined);
        await once(socket, 'connect');
        socket.write(sent);
        if (sent.startsWith(upgrade)) await once(socket, 'data');
        // Daqui em diante, nem o pedido de fechar é lido.
        return socket.pause();
      }),
    );
    const started = performance.now();
    await server.close();
    expect(performance.now() - started).toBeLessThan(5_000);
    // O fim do desligamento aconteceu: todos ausentes e os relógios parados.
    expect(server.savedGame().clock!.runningSince).toBeNull();
    expect(errors).toEqual([]);
    for (const socket of stalled) socket.destroy();
    await server.start();
  }, 60_000);

  /** Um banco novo, em uma pasta só dele, e o programa de verdade usando-o. */
  function launch(): { folder: string; file: string; child: ChildProcess } {
    const folder = mkdtempSync(join(tmpdir(), 'rota-sinal-'));
    const file = join(folder, 'teste.db');
    migrate(file);
    return { folder, file, child: spawnServer(file) };
  }

  it('o programa de verdade sai com código 0 ao receber o sinal, com a sala gravada', async () => {
    const { folder, file, child } = launch();
    let output = '';
    child.stdout!.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr!.on('data', (chunk: Buffer) => (output += chunk.toString()));
    let socket: Socket | undefined;
    try {
      await until(() => output.includes('no ar em'), 'servidor no ar', 20_000);
      const url = /http:\/\/localhost:\d+/.exec(output)![0];
      socket = io(url, { transports: ['websocket'], reconnection: false });
      const created = (await socket.emitWithAck('room:create', { name: 'Ana' })) as { ok: boolean };
      expect(created.ok).toBe(true);
      const exited = new Promise<number | null>((done) => child.once('exit', done));
      child.send('SIGTERM');
      expect(await exited).toBe(0);
      for (const line of output.trim().split('\n')) expect(JSON.parse(line)).toMatchObject({ level: 'info' });
      // Saindo direito, o banco volta a ser um arquivo só.
      expect(readdirSync(folder)).toEqual([basename(file)]);
      const db = new Database(file, { readonly: true });
      expect(db.prepare('SELECT COUNT(*) AS total FROM Room').get()).toEqual({ total: 1 });
      db.close();
    } finally {
      socket?.disconnect();
      child.kill();
      await pause(100);
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 40_000);

  it('fechar a janela do terminal, no Windows, também é um desligamento, e o log diz que foi isso', async () => {
    const { folder, child } = launch();
    let output = '';
    child.stdout!.on('data', (chunk: Buffer) => (output += chunk.toString()));
    try {
      await until(() => output.includes('no ar em'), 'servidor no ar', 20_000);
      const exited = new Promise<number | null>((done) => child.once('exit', done));
      child.send('SIGHUP');
      if (process.platform !== 'win32') return;
      expect(await exited).toBe(0);
      expect(output).toContain('a janela foi fechada');
    } finally {
      child.kill();
      await pause(100);
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 40_000);

  it('um defeito que ninguém tratou sai no log, em uma linha, sem token, e o programa para com erro', async () => {
    const token = newToken();
    const { folder, file, child } = launch();
    child.kill();
    const broken = spawnServer(file, `process.once('message',()=>setImmediate(()=>{throw new Error('defeito ${token}')}))`);
    let output = '';
    broken.stdout!.on('data', (chunk: Buffer) => (output += chunk.toString()));
    let failure = '';
    broken.stderr!.on('data', (chunk: Buffer) => (failure += chunk.toString()));
    try {
      await until(() => output.includes('no ar em'), 'servidor no ar', 20_000);
      const exited = new Promise<number | null>((done) => broken.once('close', done));
      broken.send('agora');
      expect(await exited).toBe(1);
      const records = failure.trim().split('\n');
      expect(records).toHaveLength(1);
      expect(JSON.parse(records[0]!)).toMatchObject({ level: 'error', area: 'servidor', message: 'defeito [oculto]' });
      expect(failure).not.toContain(token);
    } finally {
      broken.kill();
      await pause(100);
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 40_000);

  // É o que acontece quando falta luz. O que já foi confirmado ainda está no arquivo "-wal".
  it('morto de repente, o programa não perde o que já tinha confirmado', async () => {
    const { folder, file, child } = launch();
    let output = '';
    child.stdout!.on('data', (chunk: Buffer) => (output += chunk.toString()));
    let socket: Socket | undefined;
    try {
      await until(() => output.includes('no ar em'), 'servidor no ar', 20_000);
      socket = io(/http:\/\/localhost:\d+/.exec(output)![0], { transports: ['websocket'], reconnection: false });
      const created = (await socket.emitWithAck('room:create', { name: 'Ana' })) as Ack<NewSession>;
      if (!created.ok) throw new Error(created.error.message);
      const exited = new Promise((done) => child.once('exit', done));
      child.kill('SIGKILL');
      await exited;
      expect(readdirSync(folder)).toContain(`${basename(file)}-wal`);

      server = await new TestServer({ databaseFile: file }).start();
      const back = await server.client();
      await back.resume(created.data.room.code, created.data.token);
      expect(back.room!.players.map(({ name }) => name)).toEqual(['Ana']);
      await server.stop();
    } finally {
      socket?.disconnect();
      child.kill();
      await pause(100);
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 40_000);
});
