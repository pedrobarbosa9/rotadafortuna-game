import type { Timer } from '@rota/shared';

const MINUTE_MS = 60_000;
/** Quantos minutos antes do fim a mesa é avisada. */
const WARNINGS = [5, 1];
/** Uma aba que dormiu atravessa a marca de uma vez, e o aviso diria um tempo que já não resta. */
const LATE_MS = 20_000;

/** "1:05:09", "12:34", "0:07". */
export function clockText(ms: number): string {
  const left = Math.ceil(ms / 1000);
  const hours = Math.floor(left / 3600);
  const minutes = String(Math.floor((left % 3600) / 60)).padStart(hours > 0 ? 2 : 1, '0');
  return `${hours > 0 ? `${hours}:` : ''}${minutes}:${String(left % 60).padStart(2, '0')}`;
}

export const isEnding = (left: number): boolean => left <= WARNINGS[0]! * MINUTE_MS;

/** Se entre um olhar e o outro o relógio passou por uma das marcas, quantos minutos ela diz que faltam. */
export function warningBetween(before: number | null, left: number | null): number | null {
  if (before === null || left === null) return null;
  return WARNINGS.find((minutes) => before > minutes * MINUTE_MS && left <= minutes * MINUTE_MS && left > minutes * MINUTE_MS - LATE_MS) ?? null;
}

export const isPaused = ({ runningSince }: Timer): boolean => runningSince === null;
