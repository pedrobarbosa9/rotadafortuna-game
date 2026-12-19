import type { Timer } from '@rota/shared';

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
