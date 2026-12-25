import type { GameState, Replay, ReplayStart, ReplayStep } from '@rota/shared';
import { applyAction, applySystemAction } from './applyAction';
import type { EngineResult } from './core/draft';
import type { Rng } from './core/rng';
import { pauseAllTimers } from './core/timer';
import { createGame } from './createGame';
import { createRuleset } from './data/rulesets';

/** A repetição não bate com a partida: as regras mudaram desde então, ou o arquivo foi alterado. */
export class ReplayError extends Error {}

/** O mesmo sorteio, anotando o que saiu. */
export function recordDraws(rng: Rng): { rng: Rng; draws: number[] } {
  const draws: number[] = [];
  const int = (maxExclusive: number): number => {
    const value = rng.int(maxExclusive);
    draws.push(value);
    return value;
  };
  return { rng: { int }, draws };
}

/** Executa com os sorteios anotados. Pedir mais, menos ou outros é sinal de que a partida tomou outro caminho. */
function withDraws(draws: readonly number[], run: (rng: Rng) => EngineResult): EngineResult {
  let used = 0;
  const int = (maxExclusive: number): number => {
    const value = draws[used++];
    if (value === undefined || value >= maxExclusive) throw new ReplayError('Um sorteio não corresponde ao que foi gravado.');
    return value;
  };
  const result = run({ int });
  if (used !== draws.length) throw new ReplayError('Sobraram sorteios que a partida não pediu.');
  return result;
}

export function startReplay(id: string, { rules, timeLimitMs, worthGoal, players, at, draws }: ReplayStart): EngineResult {
  return withDraws(draws, (rng) => createGame({ id, ruleset: createRuleset(rules), timeLimitMs, worthGoal, players }, { rng, now: at }));
}

export function applyReplayStep(state: GameState, step: ReplayStep): EngineResult {
  const before = step.pausedAt === undefined ? state : pauseAllTimers(state, step.pausedAt);
  return withDraws(step.draws, (rng) => {
    const context = { rng, now: step.at };
    return step.by === null ? applySystemAction(before, step.action, context) : applyAction(before, step.by, step.action, context);
  });
}

/** Refaz a partida inteira, entregando cada transição, e confere se ela terminou como a de verdade. */
export function* playReplay({ id, start, steps, end }: Replay): Generator<EngineResult, void> {
  let result = startReplay(id, start);
  yield result;
  for (const step of steps) {
    result = applyReplayStep(result.state, step);
    yield result;
  }
  const { version, result: outcome } = result.state;
  if (version !== end.version || outcome?.winnerId !== end.winnerId) throw new ReplayError('A repetição terminou diferente da partida.');
}
