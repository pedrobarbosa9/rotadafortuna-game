import { RULESETS } from '@rota/game-engine';
import type { RoomSettings } from '@rota/shared';

export const durationLabel = (minutes: number | null): string =>
  minutes === null ? 'Até restar um' : minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;

export function settingsSummary({ rulesetId, timeLimitMinutes }: RoomSettings): string {
  const mode = RULESETS[rulesetId].name.toLowerCase();
  return timeLimitMinutes === null ? `Modo ${mode}` : `Modo ${mode}, ${durationLabel(timeLimitMinutes)}`;
}
