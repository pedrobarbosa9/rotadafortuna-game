import { PAWNS, PLAYER_COLORS, REPLAY_FORMAT, REPLAY_VERSION, replaySchema, type GameEvent, type Replay, type ReplayStep } from '@rota/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PRESETS, ReplayError, applyReplayStep, createRuleset, createGame, pauseAllTimers, playReplay, recordDraws, startReplay } from '../src';
import { chooseBotMove, seededRng } from '../src/testing';
import { LATER, RUNS, arbitraryRules, arbitraryTurn, chooseStep, perform } from './arbitraries';

/** Uma partida de bots até o fim, anotada como o servidor a anota. */
function recorded(seed: number): { replay: Replay; events: GameEvent[]; final: ReturnType<typeof createGame>['state'] } {
  const { rules } = PRESETS.find(({ id }) => id === 'rapida')!;
  const rng = seededRng(seed);
  const players = Array.from({ length: 3 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! }));
  const opening = recordDraws(rng);
  const id = `replay-${seed}`;
  let { state, events } = createGame({ id, ruleset: createRuleset(rules), timeLimitMs: 3_600_000, worthGoal: null, players }, { rng: opening.rng, now: 5 });
  events = [...events];
  const start = { rules, timeLimitMs: 3_600_000, worthGoal: null, players, at: 5, draws: opening.draws };
  const steps: ReplayStep[] = [];
  for (let at = 10; state.phase !== 'GAME_OVER' && at < 200_000; at += 10) {
    const choice = chooseBotMove(state, rng);
    const { rng: noted, draws } = recordDraws(rng);
    const action = steps.length === 1_500 ? ({ type: 'TIME_UP' } as const) : null;
    const step: ReplayStep = action ? { by: null, action, at, draws } : { by: choice.playerId, action: choice.action, at, draws };
    const result = perform(state, step, 0, at, noted);
    state = result.state;
    events.push(...result.events);
    steps.push(step);
  }
  const end = { version: state.version, winnerId: state.result!.winnerId };
  return { replay: { format: REPLAY_FORMAT, version: REPLAY_VERSION, id, start, steps, end }, events, final: state };
}

const playAll = (replay: Replay) => [...playReplay(replay)];

describe('replay', () => {
  const { replay, events, final } = recorded(11);

  it('refaz a partida inteira: os mesmos eventos e o mesmo estado final', () => {
    const results = playAll(replay);
    expect(results.at(-1)!.state).toEqual(final);
    expect(results.flatMap((result) => result.events)).toEqual(events);
    expect(results).toHaveLength(replay.steps.length + 1);
  });

  it('um arquivo de antes de se escolher onde construir ainda abre, com a regra que valia', () => {
    const old = JSON.parse(JSON.stringify(replay)) as { start: { rules: Record<string, unknown>; worthGoal?: unknown } };
    delete old.start.rules.buildRule;
    delete old.start.worthGoal;
    expect(replaySchema.parse(old)).toEqual(replay);
  });

  it('percebe um sorteio trocado, a menos ou a mais', () => {
    const index = replay.steps.findIndex(({ draws }) => draws.length === 2);
    const withDraws = (draws: number[]): Replay => ({
      ...replay,
      steps: replay.steps.map((step, i) => (i === index ? { ...step, draws } : step)),
    });
    const [first, second] = replay.steps[index]!.draws as [number, number];
    expect(() => playAll(withDraws([first]))).toThrow(ReplayError);
    expect(() => playAll(withDraws([first, second, 1]))).toThrow(ReplayError);
    expect(() => playAll(withDraws([first, 6]))).toThrow(ReplayError);
    // Um dado possível, mas outro: a partida toma outro caminho e não termina igual.
    expect(() => playAll(withDraws([(first + 1) % 6, second]))).toThrow();
  });

  it('percebe um passo a menos e um desfecho que não foi o da partida', () => {
    expect(() => playAll({ ...replay, steps: replay.steps.slice(0, -1) })).toThrow(ReplayError);
    const other = replay.start.players.find(({ id }) => id !== replay.end.winnerId)!.id;
    expect(() => playAll({ ...replay, end: { ...replay.end, winnerId: other } })).toThrow(ReplayError);
  });

  it('guarda a pausa: os relógios param na hora em que a mesa parou', () => {
    const { state } = startReplay('pausa', { ...replay.start, draws: replay.start.draws });
    const running = applyReplayStep(state, { by: null, action: { type: 'SET_TIMERS', clockRunning: true, auctionRunning: true }, at: 1_000, draws: [] }).state;
    const step: ReplayStep = { by: null, action: { type: 'SET_TIMERS', clockRunning: true, auctionRunning: true }, at: 90_000, draws: [], pausedAt: 11_000 };
    const resumed = applyReplayStep(running, step).state;
    expect(resumed.clock).toEqual(perform(pauseAllTimers(running, 11_000), step, 0, 90_000).state.clock);
    // Os 79 segundos em que o servidor esteve fora não foram cobrados de ninguém.
    expect(resumed.clock!.remainingMs).toBe(3_600_000 - (11_000 - replay.start.at));
  });

  it('qualquer sequência de ações, em qualquer mesa, refaz o mesmo caminho', { timeout: 0 }, async () => {
    await fc.assert(
      fc.property(arbitraryRules, fc.nat(1_000_000), arbitraryTurn, (rules, seed, choices) => {
        const players = [0, 1, 2].map((i) => ({ id: `p${i}`, name: `P${i}`, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! }));
        const opening = recordDraws(seededRng(seed));
        const setup = { id: 'x', ruleset: createRuleset(rules), timeLimitMs: null, worthGoal: null, players };
        let { state } = createGame(setup, { rng: opening.rng, now: 1 });
        let again = startReplay('x', { rules, timeLimitMs: null, worthGoal: null, players, at: 1, draws: opening.draws }).state;
        for (const [i, choice] of choices.entries()) {
          if (state.phase === 'GAME_OVER') return;
          const chosen = chooseStep(state, choice);
          const { rng, draws } = recordDraws(seededRng(choice.seed));
          const at = LATER * (i + 1);
          const result = perform(state, chosen, 0, at, rng);
          const repeated = applyReplayStep(again, { ...chosen, at, draws } as ReplayStep);
          expect(repeated).toEqual(result);
          state = result.state;
          again = repeated.state;
        }
      }),
      RUNS,
    );
  });
});
