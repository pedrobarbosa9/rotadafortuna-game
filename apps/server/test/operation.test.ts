import { execFile, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { TITLES } from '@rota/game-engine';
import type { Ack, GameAction, GameEvent, NewSession } from '@rota/shared';
import Database from 'better-sqlite3';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT } from '../src/config';
import { formatLog, setLogFormat } from '../src/services/log';
import { hashToken, newToken } from '../src/services/identity';
import { TestServer, inSync, migrate, pause, spawnServer, startTable, until } from './harness';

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

  it('não espera por aparelho que não responde: tela bloqueada, pedido pela metade ou conexão calada', async () => {
    server = await new TestServer().start();
    await startTable(server, ['Ana', 'Bia'], { maxPlayers: 6, rulesetId: 'leilao', timeLimitMinutes: 20 });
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
    // Um arquivo só: quem guardar a cópia em outro lugar não deixa um pedaço para trás.
    expect(readdirSync(dirname(target)).filter((name) => name.startsWith(basename(target)))).toEqual([basename(target)]);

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

describe('conferir as partidas antes de atualizar', () => {
  const run = promisify(execFile);
  const check = (...args: string[]): Promise<{ stdout: string }> =>
    run(process.execPath, ['--import', 'tsx', resolve(ROOT, 'scripts/check-games.mjs'), ...args], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: `file:${server.databaseFile}` },
    });

  it('com o jogo ligado, diz que todas abrem, inclusive as de formato antigo', async () => {
    server = await new TestServer().start();
    expect((await check()).stdout).toBe('Não há partidas gravadas.\n');
    await startTable(server, ['Ana', 'Bia']);
    await startTable(server, ['Caio', 'Duda']);
    const db = new Database(server.databaseFile);
    db.exec("UPDATE Game SET state = json_set(state, '$.schemaVersion', 1)");
    db.close();
    expect((await check()).stdout).toBe('As 2 partidas gravadas abrem nesta versão.\n');
  });

  it('acusa a sala de cada partida que não abriria, sem alterar nada nem mostrar apelidos', async () => {
    server = await new TestServer().start();
    const { code: broken } = await startTable(server, ['Ana', 'Bia']);
    const { code: future } = await startTable(server, ['Caio', 'Duda']);
    const { code: healthy } = await startTable(server, ['Enzo', 'Fabi']);
    await server.close();
    const db = new Database(server.databaseFile);
    const change = db.prepare(
      'UPDATE Game SET state = json_set(state, ?, ?) WHERE roomId = (SELECT id FROM Room WHERE code = ?)',
    );
    change.run('$.bank.cash', 1, broken);
    change.run('$.schemaVersion', 99, future);
    db.close();
    const before = readFileSync(server.databaseFile);

    const { code, stderr } = (await check().catch((error: unknown) => error)) as { code: number; stderr: string };
    expect(code).toBe(1);
    expect(stderr).toMatch(/^2 de 3 partida/);
    expect(stderr).toContain(`sala ${broken}, partida `);
    expect(stderr).toContain(`sala ${future}, partida `);
    expect(stderr).not.toContain(healthy);
    expect(stderr).not.toMatch(/Ana|Bia|Caio|Duda/);
    expect(readFileSync(server.databaseFile).equals(before)).toBe(true);
    await server.start();
  });

  it('lê também uma cópia, e explica quando não há o que ler', async () => {
    server = await new TestServer().start();
    await expect(check('nao-existe.db')).rejects.toThrow(/Não há banco em/);
    await expect(check(resolve(ROOT, 'package.json'))).rejects.toThrow(/não pôde ser lido/);
  });
});

describe('estatísticas das partidas', () => {
  const stats = async (...args: string[]): Promise<string> => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', resolve(ROOT, 'scripts/match-stats.mjs'), ...args], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: `file:${server.databaseFile}` },
    });
    return stdout;
  };

  it('com o jogo ligado, resume só as terminadas, sem apelido, código nem gravação', async () => {
    server = await new TestServer().start();
    expect(await stats()).toBe('Nenhuma partida terminada no banco.\n');

    const { code, seats } = await startTable(server, ['Ana', 'Bia', 'Caio']);
    const { code: open } = await startTable(server, ['Duda', 'Enzo']);
    const [first, second, third] = [seats[0]!, seats[1]!, seats[2]!];
    server.dice.next(1, 2);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    await first.ok('room:leave');
    await second.ok('room:leave');
    await until(() => third.game?.phase === 'GAME_OVER', 'fim da partida');
    const before = readFileSync(server.databaseFile);

    const text = await stats();
    expect(text).toContain('3 jogadores, modo tradicional, restou um: 1 partida(s)');
    // Os bens de quem saiu voltaram ao banco.
    expect(text).toContain(`Títulos livres no fim: ${TITLES.length}.`);
    expect(text).toContain('Primeiro grupo completo: nunca');
    expect(text).toContain('0 falência(s), 2 abandono(s)');
    expect(text).toContain('Vitórias por ordem de jogada: 0 0 1');
    expect(text).toContain('1 partida(s) sem fim ficaram de fora.');
    for (const secret of [code, open, 'Ana', 'Bia', 'Caio', 'Duda', 'Enzo']) expect(text).not.toContain(secret);
    expect(readFileSync(server.databaseFile).equals(before)).toBe(true);
  });

  it('encontra o turno em que o primeiro grupo se completou, também por negócio', async () => {
    server = await new TestServer().start();
    const { seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    await first.ok('room:leave');
    await until(() => second.game?.phase === 'GAME_OVER', 'fim da partida');

    // Acrescenta ao registro as duas compras e o negócio, sem depender de onde os peões cairiam.
    const [a, b] = [first.playerId, second.playerId];
    const nothing = { propertyIds: [], cash: 0, cardIds: [] };
    const db = new Database(server.databaseFile);
    const add = db.prepare("INSERT INTO GameEvent (gameId, seq, type, payload, at) SELECT id, ?, '', ?, updatedAt FROM Game");
    [
      { type: 'TURN_STARTED', playerId: a, turn: 6 },
      { type: 'PROPERTY_BOUGHT', playerId: a, propertyId: 'cidade-velha', price: 70_000 },
      { type: 'TURN_STARTED', playerId: b, turn: 7 },
      { type: 'PROPERTY_BOUGHT', playerId: b, propertyId: 'umarizal', price: 90_000 },
      { type: 'TURN_STARTED', playerId: a, turn: 8 },
      { type: 'TRADE_ACCEPTED', trade: { fromId: a, toId: b, offer: { ...nothing, cash: 90_000 }, request: { ...nothing, propertyIds: ['umarizal'] } } },
    ].forEach((event, i) => add.run(1_000 + i, JSON.stringify(event)));
    db.close();
    expect(await stats()).toContain('Primeiro grupo completo: turno 8\n');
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
