import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { PRESETS, TITLES } from '@rota/game-engine';
import { RULE_LIMITS } from '@rota/shared';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT } from '../src/config';
import { setLogFormat } from '../src/services/log';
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

describe('cópias de segurança', () => {
  const run = promisify(execFile);
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'rota-copias-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

  const copyAged = (name: string, days: number): string => {
    const file = join(folder, name);
    writeFileSync(file, 'cópia');
    const at = new Date(Date.now() - days * 86_400_000);
    utimesSync(file, at, at);
    return name;
  };
  const prune = (...args: string[]) => run(process.execPath, [resolve(ROOT, 'scripts/prune-backups.mjs'), '--dir', folder, ...args], { cwd: ROOT });

  it('db:prune apaga só as cópias do jogo com mais dias que o pedido, e só com --yes', async () => {
    const [windows, linux, set, mine, recent] = [
      copyAged('rota-2026-01-01_04-00-00.db', 8),
      copyAged('rota-20260101-040000.db', 7.1),
      copyAged('rota.db.antes-restauracao-20260101-040000', 30),
      copyAged('minha-copia.db', 400),
      copyAged('rota-2026-01-09_04-00-00.db', 6.9),
    ];
    const everything = [windows, linux, set, mine, recent].sort();
    const { stdout } = await prune('--days', '7', '--dry-run', '--yes');
    for (const name of [windows, linux, set]) expect(stdout).toContain(name);
    for (const name of [mine, recent]) expect(stdout).not.toContain(name);
    expect(stdout).toContain('Seriam apagadas: 3. Guardadas: 1. Nada foi alterado.');
    await expect(prune('--days', '7')).rejects.toMatchObject({ stderr: expect.stringContaining('Repita com --yes') });
    await expect(prune('--yes')).rejects.toMatchObject({ stderr: expect.stringContaining('Diga quantos dias') });
    await expect(prune('--days', '-3', '--yes')).rejects.toBeDefined();
    expect(readdirSync(folder).sort()).toEqual(everything);

    expect((await prune('--days', '7', '--yes')).stdout).toBe('Cópias antigas apagadas: 3. Guardadas: 1.\n');
    expect(readdirSync(folder).sort()).toEqual([mine, recent].sort());
    // Para quem só volta amanhã, a de 6,9 dias já precisa sair hoje.
    await prune('--days', '7', '--daily', '--yes');
    expect(readdirSync(folder)).toEqual([mine]);
  });

  const drill = () =>
    run(process.execPath, [resolve(ROOT, 'scripts/restore-drill.mjs'), folder], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: `file:${join(folder, 'intocado.db')}` },
    });

  it('o ensaio de restauração prova que a cópia mais recente volta, e acusa quando não volta', async () => {
    await expect(drill()).rejects.toMatchObject({ stderr: expect.stringContaining('Não há cópia nenhuma') });
    // Um banco criado como na instalação: o ensaio aplica as migrações, e elas precisam saber quais já valem.
    const databaseFile = join(folder, 'jogo.db');
    const script = (name: string, ...args: string[]) =>
      run(process.execPath, [resolve(ROOT, 'scripts', name), ...args], { cwd: ROOT, env: { ...process.env, DATABASE_URL: `file:${databaseFile}` } });
    await script('migrate.mjs');
    server = await new TestServer({ databaseFile }).start();
    await startTable(server, ['Ana', 'Bia']);
    const backup = (name: string) => script('backup.mjs', join(folder, name));
    await backup('rota-2026-01-01_04-00-00.db');
    expect((await drill()).stdout).toMatch(/^rota-2026-01-01_04-00-00\.db, de 0 hora\(s\) atrás, restaura bem\. A única partida gravada abre/);

    await server.close();
    const db = new Database(databaseFile);
    db.exec("UPDATE Game SET state = '{}'");
    db.close();
    await backup('rota-2026-01-02_04-00-00.db');
    await expect(drill()).rejects.toMatchObject({ stderr: expect.stringMatching(/ensaio falhou com rota-2026-01-02.*não consegui conferir as partidas/s) });
    // Nem o banco nem as cópias mudam, e nada fica para trás na pasta temporária.
    expect(readdirSync(folder).filter((name) => !name.startsWith('jogo')).sort()).toEqual([
      'rota-2026-01-01_04-00-00.db',
      'rota-2026-01-02_04-00-00.db',
    ]);

    const old = new Date(Date.now() - 5 * 86_400_000);
    rmSync(join(folder, 'rota-2026-01-02_04-00-00.db'));
    utimesSync(join(folder, 'rota-2026-01-01_04-00-00.db'), old, old);
    await expect(drill()).rejects.toMatchObject({ stderr: expect.stringContaining('o backup diário pode ter parado') });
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

  it('partidas com cada conjunto de regras e com os limites delas também abrem', async () => {
    server = await new TestServer().start();
    const extreme = (edge: 'min' | 'max') =>
      Object.fromEntries(Object.entries(RULE_LIMITS).map(([rule, limits]) => [rule, limits[edge]]));
    const tables = [
      ...PRESETS.map(({ rules, timeLimitMinutes }) => settingsWith({ ...rules, timeLimitMinutes })),
      settingsWith({ ...extreme('min'), housesPerHotel: 3, doublesFullGroupRent: false, skipsIdle: false }),
      settingsWith({ ...extreme('max'), auctionOnDecline: true }),
    ];
    for (const settings of tables) await startTable(server, ['Ana', 'Bia'], settings);
    expect((await check()).stdout).toBe(`As ${tables.length} partidas gravadas abrem nesta versão.\n`);
  });

  it('acusa também o evento que sairia do histórico e a sala com regras ilegíveis', async () => {
    server = await new TestServer().start();
    const { code } = await startTable(server, ['Ana', 'Bia']);
    await server.close();
    server.rewriteEvents((payload, seq) => (seq === 1 ? JSON.stringify({ type: 'FESTA', v: 1 }) : payload));
    const refusal = (text: string | RegExp) => ({ stderr: expect.stringMatching(text) as string });
    await expect(check()).rejects.toMatchObject(refusal(`perdem parte do histórico:\n- sala ${code}, partida [\\w-]+: 1 evento\\(s\\) fora do histórico: 1 \\(FESTA: tipo desconhecido\\)`));
    const db = new Database(server.databaseFile);
    db.exec("UPDATE Room SET settings = '{'");
    db.close();
    await expect(check()).rejects.toMatchObject(refusal(`sala ${code}: as regras gravadas não podem ser lidas`));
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
    expect(text).toContain('3 jogadores, partida clássica, restou um: 1 partida(s)');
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
    const trade = { id: 't1', fromId: a, toId: b, offer: { ...nothing, cash: 90_000 }, request: { ...nothing, propertyIds: ['umarizal'] } };
    const db = new Database(server.databaseFile);
    const add = db.prepare("INSERT INTO GameEvent (gameId, seq, type, payload, at) SELECT id, ?, '', ?, updatedAt FROM Game");
    [
      { type: 'TURN_STARTED', playerId: a, turn: 6 },
      { type: 'PROPERTY_BOUGHT', playerId: a, propertyId: 'cidade-velha', price: 70_000 },
      { type: 'TURN_STARTED', playerId: b, turn: 7 },
      { type: 'PROPERTY_BOUGHT', playerId: b, propertyId: 'umarizal', price: 90_000 },
      { type: 'TURN_STARTED', playerId: a, turn: 8 },
      { type: 'TRADE_ACCEPTED', trade },
    ].forEach((event, i) => add.run(1_000 + i, JSON.stringify(event)));
    db.close();
    expect(await stats()).toContain('Primeiro grupo completo: turno 8\n');

    // O mesmo para outro programa ler. Nem ali há apelidos ou códigos.
    const json = await stats('--json');
    expect(JSON.parse(json)).toMatchObject({
      tables: [{ name: '2 jogadores, partida clássica, restou um', matches: 1, firstFullGroupTurn: 8, trades: 1, abandonments: 1, winsBySeat: [0, 1] }],
      unfinished: 0,
      unreadable: 0,
    });
    expect(json).not.toMatch(/Ana|Bia/);

    // Partida com bot fica à parte, seja ele da mesa desde o começo ou no lugar de quem caiu.
    const change = new Database(server.databaseFile);
    change.prepare('UPDATE RoomPlayer SET isBot = 1 WHERE id = ?').run(b);
    expect(await stats()).toContain('restou um, com bots: 1 partida(s)');
    change.prepare('UPDATE RoomPlayer SET isBot = 0').run();
    change.prepare("INSERT INTO GameEvent (gameId, seq, type, payload, at) SELECT id, 2000, '', ?, updatedAt FROM Game").run(JSON.stringify({ type: 'BOT_CONTROL', playerId: a, isOn: true }));
    expect(await stats()).toContain('restou um, com bots: 1 partida(s)');
    change.close();
  });
});
