import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { GameAction, GameEvent } from '@rota/shared';
import Database from 'better-sqlite3';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT } from '../src/config';
import { formatLog, setLogFormat } from '../src/services/log';
import { hashToken, newToken } from '../src/services/identity';
import { TestServer, inSync, migrate, pause, startTable, until } from './harness';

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
    const settings = { maxPlayers: 6, rulesetId: 'leilao', timeLimitMinutes: 20 };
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

  it('o programa de verdade sai com código 0 ao receber o sinal, com a sala gravada', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'rota-sinal-'));
    const file = join(folder, 'teste.db');
    migrate(file);
    // O Windows não entrega SIGTERM a um processo filho. O aviso chega por mensagem e vira o sinal lá dentro.
    const relay = "data:text/javascript,process.on('message',(signal)=>process.emit(signal))";
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', relay, 'src/index.ts'], {
      cwd: resolve(ROOT, 'apps/server'),
      env: { ...process.env, PORT: '0', DATABASE_URL: `file:${file}`, LOG_FORMAT: 'json' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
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
});

describe('backup', () => {
  const run = promisify(execFile);
  const backup = (target: string): Promise<{ stdout: string }> =>
    run(process.execPath, [resolve(ROOT, 'scripts/backup.mjs'), target], {
      env: { ...process.env, DATABASE_URL: `file:${server.databaseFile}` },
    });

  it('copia com a partida em andamento, e a cópia abre no ponto em que foi tirada', async () => {
    server = await new TestServer().start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    await inSync(first, second);
    const target = `${server.databaseFile}.copia`;
    await backup(target);
    await first.act({ type: 'END_TURN' });

    const restored = new TestServer({ databaseFile: target });
    await restored.start();
    try {
      const back = await restored.client();
      await back.resume(code, first.token);
      expect(back.game!.phase).toBe('PROPERTY_MANAGEMENT');
      expect(back.game!.properties['rio-vermelho']!.ownerId).toBe(first.playerId);
    } finally {
      await restored.stop();
    }
  });

  it('não substitui uma cópia que já existe', async () => {
    server = await new TestServer().start();
    const target = `${server.databaseFile}.copia`;
    await backup(target);
    await expect(backup(target)).rejects.toThrow(/Já existe um arquivo/);
  });
});

describe('registro de erros', () => {
  it('em JSON é uma linha por registro, com o contexto', () => {
    const line = formatLog(
      'json',
      { level: 'error', area: 'erro interno', message: 'quebrou', detail: 'linha 1\nlinha 2', room: 'ABC234', event: 'game:action' },
      new Date('2026-12-20T10:00:00Z'),
    );
    expect(line).not.toContain('\n');
    expect(JSON.parse(line)).toEqual({
      time: '2026-12-20T10:00:00.000Z',
      level: 'error',
      area: 'erro interno',
      message: 'quebrou',
      detail: 'linha 1\nlinha 2',
      room: 'ABC234',
      event: 'game:action',
    });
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

  it.each(['text', 'json'] as const)('em %s o erro interno diz a sala e o evento, e o jogador só vê a mensagem pronta', async (format) => {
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
    expect(errors[0]).toContain(code);
    expect(errors[0]).toContain('room:join');
    expect(errors[0]).not.toContain(ana.token);
    if (format === 'json') expect(JSON.parse(errors[0]!)).toMatchObject({ level: 'error', area: 'erro interno', room: code });
    else expect(errors[0]).toMatch(/^\[erro interno\]/);
  });
});
