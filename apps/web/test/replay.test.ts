import {
  CLASSIC,
  ReplayError,
  applyAction,
  createGame,
  createRuleset,
  netWorth,
  playReplay,
  recordDraws,
  toPublicState,
  type Rng,
} from '@rota/game-engine';
import { chooseBotMove, seededRng } from '@rota/game-engine/testing';
import { REPLAY_FORMAT, REPLAY_VERSION, RETIRED_RULE, replaySchema, type GameEvent, type GameState, type Replay, type ReplayStep } from '@rota/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { routeOf } from '../src/hooks/useRoute';
import { Tape } from '../src/features/replay/tape';
import { resultText, summarize } from '../src/features/endgame/resultText';

const PLAYERS = [
  { id: 'a', name: 'Ana', color: 'coral', pawn: 'capivara' },
  { id: 'b', name: 'Bia', color: 'ouro', pawn: 'pipa' },
  { id: 'c', name: 'Caio', color: 'celeste', pawn: 'bonde' },
] as const;

let replay: Replay;
/** O estado depois de cada passo, guardado enquanto a partida acontecia. */
const real: GameState[] = [];
const events: GameEvent[] = [];

beforeAll(() => {
  const source: Rng = seededRng(11);
  const rules = { ...CLASSIC.rules, auctionOnDecline: true, salary: 50_000 };
  const opening = recordDraws(source);
  let result = createGame({ id: 'x1', ruleset: createRuleset(rules), timeLimitMs: null, worthGoal: null, players: [...PLAYERS] }, { rng: opening.rng, now: 1_000 });
  real.push(result.state);
  events.push(...result.events);
  const steps: ReplayStep[] = [];
  for (let at = 2_000; result.state.phase !== 'GAME_OVER' && steps.length < 8_000; at += 1_000) {
    const { playerId, action } = chooseBotMove(result.state, source);
    const { rng, draws } = recordDraws(source);
    result = applyAction(result.state, playerId, action, { rng, now: at });
    steps.push({ by: playerId, action, at, draws });
    real.push(result.state);
    events.push(...result.events);
  }
  replay = {
    format: REPLAY_FORMAT,
    version: REPLAY_VERSION,
    id: 'x1',
    start: { rules, timeLimitMs: null, worthGoal: null, players: [...PLAYERS], at: 1_000, draws: opening.draws },
    steps,
    end: { version: result.state.version, winnerId: result.state.result!.winnerId },
  };
});

describe('replay', () => {
  it('um arquivo salvo e aberto de novo refaz a mesma partida', () => {
    const read = replaySchema.parse(JSON.parse(JSON.stringify(replay)));
    expect([...playReplay(read)].at(-1)!.state).toEqual(real.at(-1));
  });

  it('vai a qualquer jogada, com o estado e o histórico daquele momento, e sem a ordem dos baralhos', async () => {
    const tape = await Tape.record(replay);
    expect(tape.last).toBe(replay.steps.length);
    for (const position of [0, 1, 24, 25, 26, Math.floor(tape.last / 2), tape.last - 1, tape.last]) {
      const shown = tape.stateAt(position);
      expect({ ...shown, auction: null }).toEqual({ ...toPublicState(real[position]!), auction: null });
      expect(shown.auction?.timer.runningSince ?? null).toBeNull();
      expect(tape.historyUntil(position, 100_000)).toEqual(events.filter(({ seq }) => seq <= real[position]!.eventSeq));
    }
    expect(tape.historyUntil(tape.last, 600)).toHaveLength(600);
    expect(tape.turnStarts).toHaveLength(real.at(-1)!.turn);
    expect(tape.turnAt(tape.turnStarts[4]! + 1)).toBe(4);
  });

  it('pesa o patrimônio de cada pessoa em cada jogada, até ela sair da partida', async () => {
    const { worthLines, last } = await Tape.record(replay);
    const { winnerId, standings } = real.at(-1)!.result!;
    for (const { id } of PLAYERS) {
      const line = worthLines[id]!;
      const out = real.findIndex((state) => state.players[id]!.status !== 'ACTIVE');
      expect(line).toEqual(
        out === -1 ? real.map((state) => netWorth(state, id)) : [...real.slice(0, out).map((state) => netWorth(state, id)), null],
      );
    }
    expect(worthLines[winnerId]!.length).toBe(last + 1);
    expect(worthLines[winnerId]!.at(-1)).toBe(standings[0]!.netWorth);
  });

  it('recusa um arquivo mexido, dizendo o que houve', async () => {
    const changed = (change: (copy: Replay) => void): Promise<Tape> => {
      const copy = structuredClone(replay);
      change(copy);
      return Tape.record(copy);
    };
    await expect(changed(({ end }) => void (end.winnerId = 'ninguem'))).rejects.toThrow(ReplayError);
    await expect(changed(({ steps }) => void steps.splice(3, 1))).rejects.toThrow(ReplayError);
    await expect(changed(({ steps }) => void steps[0]!.draws.push(1))).rejects.toThrow(/sorteios/i);
    await expect(changed(({ steps }) => void (steps[0]!.by = 'intruso'))).rejects.toThrow(ReplayError);
    await expect(changed(({ start }) => void start.draws.pop())).rejects.toThrow(/sorteio/i);
  });

  it('um arquivo de quando havia prêmio na praça abre, a não ser que a mesa tenha usado uma regra que saiu do jogo', () => {
    const read = (rules: object) => replaySchema.safeParse({ ...replay, start: { ...replay.start, rules: { ...replay.start.rules, ...rules } } });
    expect(read({ squarePrize: false, festival: false }).data).toEqual(replay);
    // Sem o campo do prêmio, a festa é a de hoje.
    expect(read({ festival: true }).success).toBe(true);
    for (const rules of [{ squarePrize: true }, { squarePrize: false, festival: true }]) {
      expect(read(rules).error?.issues.map(({ message }) => message)).toEqual([RETIRED_RULE]);
    }
  });

  it('o formato do arquivo recusa o que não é um replay', () => {
    const invalid = (change: object): boolean => !replaySchema.safeParse({ ...replay, ...change }).success;
    expect(invalid({ format: 'outra-coisa' })).toBe(true);
    expect(invalid({ version: 2 })).toBe(true);
    expect(invalid({ extra: 1 })).toBe(true);
    expect(invalid({ id: '__proto__' })).toBe(true);
    expect(invalid({ steps: [{ by: 'a', action: { type: 'FESTA' }, at: 1, draws: [] }] })).toBe(true);
    expect(invalid({ steps: [{ by: null, action: { type: 'ROLL' }, at: 1, draws: [] }] })).toBe(true);
    expect(invalid({ start: { ...replay.start, players: replay.start.players.slice(1, 2) } })).toBe(true);
    expect(replaySchema.safeParse(null).success).toBe(false);
  });
});

describe('resultado para compartilhar', () => {
  it('diz quem venceu, a classificação e até três destaques, sem nada da sala', () => {
    const game = toPublicState(real.at(-1)!);
    const bought = events.filter(({ type }) => type === 'PROPERTY_BOUGHT').slice(0, 5);
    const text = resultText(summarize(game, bought));
    const winner = game.players[game.result!.winnerId]!.name;
    expect(text).toMatch(new RegExp(`^Rota da Fortuna: ${winner} venceu!\\nA última pessoa de pé, em \\d+ `));
    expect(text).toContain(`1º ${winner}: CR$`);
    expect(text.match(/: Faliu/g)).toHaveLength(2);
    expect(text.match(/^• /gm)).toHaveLength(3);
    expect(text).not.toMatch(/sala/i);
  });
});

describe('endereços', () => {
  it('cada tela tem o seu, e o que não existe cai no início', () => {
    expect(routeOf('/sala/abc234')).toEqual({ page: 'room', code: 'ABC234' });
    expect(routeOf('/assistir/ABC234/')).toEqual({ page: 'watch', code: 'ABC234' });
    expect(routeOf('/replay')).toEqual({ page: 'replay' });
    expect(routeOf('/aprender')).toEqual({ page: 'lesson' });
    for (const other of ['', '/', '/assistir', '/assistir/../x', '/replay/1', '/sala/<b>']) expect(routeOf(other)).toEqual({ page: 'home' });
  });
});
