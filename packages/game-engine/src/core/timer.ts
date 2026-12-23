import type { GameState, Timer } from '@rota/shared';

export function createTimer(durationMs: number, now: number): Timer {
  return { remainingMs: durationMs, runningSince: now };
}

export function timeLeft(timer: Timer, now: number): number {
  const elapsed = timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince);
  return Math.max(0, timer.remainingMs - elapsed);
}

export function pauseTimer(timer: Timer, now: number): Timer {
  return { remainingMs: timeLeft(timer, now), runningSince: null };
}

export function resumeTimer(timer: Timer, now: number): Timer {
  return timer.runningSince === null ? { ...timer, runningSince: now } : timer;
}

/** Instante em que o tempo acaba, ou null se estiver pausado. */
export function deadlineOf(timer: Timer): number | null {
  return timer.runningSince === null ? null : timer.runningSince + timer.remainingMs;
}

/** A partida com todos os relógios parados como estavam em `at`: o que passou depois não conta para ninguém. */
export function pauseAllTimers(state: GameState, at: number): GameState {
  const { clock, turnTimer, auction } = state;
  return {
    ...state,
    clock: clock && pauseTimer(clock, at),
    turnTimer: turnTimer && pauseTimer(turnTimer, at),
    auction: auction && { ...auction, timer: pauseTimer(auction.timer, at) },
  };
}
