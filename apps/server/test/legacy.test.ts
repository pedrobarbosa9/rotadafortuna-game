import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RULESETS, applyAction, applySystemAction, createGame, findInvariantViolations } from '@rota/game-engine';
import { chooseBotMove, chooseRandomMove, seededRng } from '@rota/game-engine/testing';
import { DEFAULT_SETTINGS, GAME_STATE_VERSION, PAWNS, PLAYER_COLORS, type GameState } from '@rota/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { UnreadableGameError, gameStateSchema, hydrateGameState, hydrateSettings, migrateGameState } from '../src/database/gameState';
import { TestServer, inSync, startTable } from './harness';

/** JSON cru, para estragar de propósito: aqui os tipos só atrapalhariam. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Stored = Record<string, any>;

const fixture = (name: string): Record<string, Stored> =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8')) as Record<string, Stored>;

/** Partidas gravadas pelo código de antes de existir `schemaVersion`. Não regerar: são a prova. */
const OLD = fixture('partidas-v1.json');
/**
 * Da versão 1, já com o prazo da decisão. Na última, o servidor anterior ao prazo abriu a partida, jogou e devolveu
 * um prazo de outra situação. Também não regerar.
 */
const WITH_DEADLINE = fixture('partidas-v1-com-prazo.json');

/** Joga até o fim com as regras de hoje, conferindo a integridade a cada jogada. */
function playToTheEnd(start: GameState): GameState {
  const rng = seededRng(7);
  let state = start;
  for (let now = 1; now < 12_000 && state.phase !== 'GAME_OVER'; now++) {
    const { playerId, action } = chooseBotMove(state, rng);
    state = applyAction(state, playerId, action, { rng, now }).state;
    const problems = findInvariantViolations(state);
    if (problems.length > 0) expect.fail(problems.join('; '));
  }
  return state;
}

const NEUTRAL = new Set([
  'schemaVersion', 'doublesCount', 'extraRoll', 'turnEnding', 'eliminations', 'clock', 'endedAt', 'result',
  'trades', 'debts', 'auction', 'pendingPurchase', 'turnTimer',
]);

/** O que o código de hoje acrescenta às partidas gravadas antes: o valor atual do modo, sem tocar no resto. */
function withNewFields(old: Stored): Stored {
  const { decisionMs, auction } = RULESETS.tradicional.economy;
  const { fullExtendBids, lateExtendMs } = auction;
  return {
    ...old,
    schemaVersion: GAME_STATE_VERSION,
    turnTimer: null,
    auction: old.auction && { ...old.auction, bids: 0 },
    ruleset: {
      ...old.ruleset,
      economy: {
        ...old.ruleset.economy,
        decisionMs,
        auction: { ...old.ruleset.economy.auction, fullExtendBids, lateExtendMs },
      },
    },
  };
}

/** Campos que têm valor neutro: somem daqui como se ainda não existissem quando a partida foi gravada. */
function stripNeutral(state: Stored): Stored {
  const old: Stored = Object.fromEntries(Object.entries(structuredClone(state)).filter(([field]) => !NEUTRAL.has(field)));
  delete old.bank.issued;
  for (const player of Object.values<Stored>(old.players)) {
    delete player.eliminationOrder;
    delete player.jailAttempts;
    delete player.stats.timesJailed;
    delete player.stats.trades;
  }
  return old;
}

describe('partidas de antes do campo de versão', () => {
  it.each(Object.keys(OLD))('"%s" abre idêntica ao que estava gravado, só com os campos que não existiam', (name) => {
    const state = hydrateGameState(JSON.stringify(OLD[name]));
    expect(state).toEqual(withNewFields(OLD[name]!));
    expect(findInvariantViolations(state)).toEqual([]);
  });

  it.each(Object.keys(OLD).filter((name) => name !== 'encerrada'))('"%s" segue até a vitória', (name) => {
    expect(playToTheEnd(hydrateGameState(JSON.stringify(OLD[name]))).phase).toBe('GAME_OVER');
  });
});

describe('partidas da versão 1 que já tinham prazo da decisão', () => {
  it.each(Object.keys(WITH_DEADLINE))('"%s" abre sem o prazo antigo, e quem volta recebe um inteiro', (name) => {
    const old = WITH_DEADLINE[name]!;
    const state = hydrateGameState(JSON.stringify(old));
    expect(state).toEqual({ ...old, schemaVersion: GAME_STATE_VERSION, turnTimer: null, auction: old.auction && { bids: 0, ...old.auction } });

    const context = { rng: seededRng(1), now: 5_000 };
    const resumed = applySystemAction(state, { type: 'SET_TIMERS', clockRunning: true, auctionRunning: true }, context).state;
    const isWaiting = resumed.phase !== 'AUCTION';
    expect(resumed.turnTimer).toEqual(isWaiting ? { remainingMs: state.ruleset.economy.decisionMs, runningSince: 5_000 } : null);
    expect(playToTheEnd(state).phase).toBe('GAME_OVER');
  });
});

describe('campos que ainda não existiam', () => {
  const fresh = (): GameState =>
    createGame(
      {
        id: 'nova',
        ruleset: RULESETS.leilao,
        timeLimitMs: null,
        players: ['Ana', 'Bia', 'Caio'].map((name, i) => ({ id: `p${i}`, name, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! })),
      },
      { rng: seededRng(3), now: 0 },
    ).state;

  it('recebem o valor neutro, e a partida fica igual à que os tinha', () => {
    const state = fresh();
    expect(hydrateGameState(JSON.stringify(stripNeutral(state)))).toEqual(state);
    expect(playToTheEnd(hydrateGameState(JSON.stringify(stripNeutral(state)))).phase).toBe('GAME_OVER');
  });

  it('parâmetro de economia entra com o valor do modo, sem mexer nos que a partida já tinha', () => {
    const state = structuredClone(fresh()) as Stored;
    delete state.ruleset.economy.doublesToJail;
    state.ruleset.economy.salary = 123_000;
    const { economy } = hydrateGameState(JSON.stringify(state)).ruleset;
    expect(economy.doublesToJail).toBe(RULESETS.leilao.economy.doublesToJail);
    expect(economy.salary).toBe(123_000);
  });

  it('título novo no tabuleiro entra livre', () => {
    const state = structuredClone(fresh()) as Stored;
    delete state.properties['lago-sul'];
    expect(hydrateGameState(JSON.stringify(state)).properties['lago-sul']).toEqual({ ownerId: null, mortgaged: false, level: 0 });
  });

  it('campo que o esquema não conhece é guardado, não apagado', () => {
    expect(hydrateGameState(JSON.stringify({ ...fresh(), anotacao: 'x' }))).toMatchObject({ anotacao: 'x' });
  });

  it('gravar e reler não altera nenhum estado a que se chega jogando', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const rng = seededRng(seed);
      let state = fresh();
      for (let move = 1; move <= 500 && state.phase !== 'GAME_OVER'; move++) {
        const { playerId, action } = (seed % 2 ? chooseRandomMove : chooseBotMove)(state, rng);
        state = applyAction(state, playerId, action, { rng, now: move }).state;
        if (move % 10 === 0 || state.phase === 'GAME_OVER') expect(hydrateGameState(JSON.stringify(state))).toEqual(state);
      }
    }
  });

  it('regras da sala: o que falta ou não existe mais volta ao padrão', () => {
    expect(hydrateSettings('{}')).toEqual(DEFAULT_SETTINGS);
    expect(hydrateSettings('{"maxPlayers":4,"rulesetId":"extinto","timeLimitMinutes":25,"antigo":1}')).toEqual({ ...DEFAULT_SETTINGS, maxPlayers: 4 });
    const chosen = { maxPlayers: 3, rulesetId: 'leilao', timeLimitMinutes: 45 };
    expect(hydrateSettings(JSON.stringify(chosen))).toEqual(chosen);
  });
});

describe('o que não dá para abrir com segurança é recusado, e nunca adivinhado', () => {
  const change = (edit: (state: Stored) => void): string => {
    const state = structuredClone(OLD.divida!);
    edit(state);
    return JSON.stringify(state);
  };

  it.each<[string, string, RegExp]>([
    ['texto que não é JSON', '{"id":', /JSON/],
    ['JSON que não é uma partida', '[1,2]', /objeto/],
    ['sem os saldos', change((s) => delete s.players.p0.cash), /players\.p0\.cash/],
    ['sem os baralhos', change((s) => delete s.decks), /decks/],
    ['sem saber de quem é a vez', change((s) => delete s.currentPlayerId), /currentPlayerId/],
    ['fase desconhecida', change((s) => (s.phase = 'FERIAS')), /phase/],
    ['dinheiro que não fecha', change((s) => (s.players.p0.cash += 1)), /dinheiro total/],
    ['dinheiro quebrado', change((s) => (s.bank.cash += 0.5)), /bank\.cash/],
    ['carta que sumiu', change((s) => s.decks.OPORTUNIDADE.draw.pop()), /cartas/],
    ['ordem que cita quem não joga', change((s) => s.order.push('fantasma')), /não está na partida/],
    ['de um servidor mais novo', change((s) => (s.schemaVersion = GAME_STATE_VERSION + 1)), /mais novo/],
    ['versão sem sentido', change((s) => (s.schemaVersion = 'dois')), /inválida/],
  ])('%s', (_what, json, reason) => {
    expect(() => hydrateGameState(json)).toThrow(UnreadableGameError);
    expect(() => hydrateGameState(json)).toThrow(reason);
  });
});

describe('formato gravado', () => {
  it('não muda sem subir a versão', async () => {
    // Uma versão nova cria o arquivo dela sozinha. Não atualize o de uma que já foi publicada: ele é a prova.
    const format = JSON.stringify(z.toJSONSchema(gameStateSchema, { io: 'input' }), null, 1);
    await expect(
      `${format}
`,
      'O formato da partida mudou. Suba GAME_STATE_VERSION e escreva a migração: docs/ARCHITECTURE.md, "Mudar o formato da partida"',
    ).toMatchFileSnapshot(`fixtures/formato-v${GAME_STATE_VERSION}.json`);
  });
});

describe('migrações', () => {
  const chain = {
    1: (state: Stored) => ({ ...state, moedas: state.dinheiro * 100 }),
    2: (state: Stored) => ({ ...state, dono: 'banco' }),
  };

  it('rodam em ordem, só as que faltam, e marcam a versão de chegada', () => {
    expect(migrateGameState({ dinheiro: 3 }, 3, chain)).toEqual({ dinheiro: 3, moedas: 300, dono: 'banco', schemaVersion: 3 });
    expect(migrateGameState({ schemaVersion: 2, moedas: 7 }, 3, chain)).toEqual({ moedas: 7, dono: 'banco', schemaVersion: 3 });
  });

  it('um passo faltando é erro, não um pulo', () => {
    expect(() => migrateGameState({}, 4, chain)).toThrow(/falta a migração do formato 3/);
  });

  it('há caminho de todas as versões já usadas até a atual', () => {
    for (let version = 1; version <= GAME_STATE_VERSION; version++) {
      expect(() => migrateGameState({ ...OLD.leilao, schemaVersion: version })).not.toThrow();
    }
  });
});

describe('no servidor', () => {
  let server: TestServer;
  afterEach(async () => {
    vi.restoreAllMocks();
    await server.stop();
  });

  it('uma partida antiga em andamento é retomada por todos e jogada normalmente', async () => {
    server = await new TestServer().start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const [first, second] = [seats[0]!, seats[1]!];
    server.dice.next(3, 4);
    await first.act({ type: 'ROLL' });
    await first.act({ type: 'BUY' });
    await inSync(first, second);
    const { players, properties } = first.game!;

    await server.close();
    server.rewriteGame(JSON.stringify(stripNeutral(server.savedGame())));
    await server.start();

    const [ana, bia] = [await server.client(), await server.client()];
    await ana.resume(code, first.token);
    await bia.resume(code, second.token);
    expect(ana.game!.players).toEqual(players);
    expect(ana.game!.properties).toEqual(properties);
    await ana.act({ type: 'END_TURN' });
    await inSync(ana, bia);
    server.dice.next(3, 4);
    await bia.act({ type: 'ROLL' });
    await inSync(ana, bia);
    expect(ana.me.cash).toBe(1_500_000 - 120_000 + 10_000);
    // A primeira jogada já grava no formato atual.
    expect(server.savedGame().schemaVersion).toBe(GAME_STATE_VERSION);
    expect(server.audit()).toEqual([]);
  });

  it('uma partida ilegível é recusada com explicação, fica intacta no banco e volta quando puder ser lida', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server = await new TestServer().start();
    const { code, seats } = await startTable(server, ['Ana', 'Bia']);
    const { token } = seats[0]!;
    await server.close();
    const good = server.savedJson();
    const bad = JSON.stringify({ ...JSON.parse(good), schemaVersion: GAME_STATE_VERSION + 1 });
    server.rewriteGame(bad);
    await server.start();

    const ana = await server.client();
    const refusal = { ok: false, error: { code: 'GAME_UNREADABLE', message: expect.stringContaining('continua guardada') } };
    expect(await ana.send('room:resume', { code, token })).toEqual(refusal);
    // Quem abre o convite também entende o que houve.
    expect(await ana.send('room:peek', { code })).toEqual(refusal);
    expect(server.savedJson()).toBe(bad);
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toMatch(/\[partida ilegível\] \(sala [\w-]{36}, partida [\w-]{36}\)/);
    expect(logged).not.toContain(code);
    expect(logged).toContain('mais novo');
    expect(logged).not.toContain(token);
    // O resto do servidor segue: uma sala estragada não derruba as outras.
    await expect(ana.create('Ana')).resolves.toMatch(/^\w{6}$/);

    await server.close();
    server.rewriteGame(good);
    await server.start();
    const back = await server.client();
    await back.resume(code, token);
    await back.act({ type: 'ROLL' });
  });
});
