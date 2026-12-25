import { BRAND, formatMoney, type GameEvent, type GameOverReason, type GameView, type PlayerId } from '@rota/shared';
import { describeEvent } from '../history/describeEvent';
import { medalsOf } from './medals';

const MOMENTS_SHOWN = 3;

const ENDINGS: Record<GameOverReason, string> = {
  TIME_UP: 'Por patrimônio, no fim do tempo',
  AGREEMENT: 'Por patrimônio, em comum acordo',
  GOAL: 'Primeira pessoa a chegar à meta de patrimônio',
  LAST_STANDING: 'A última pessoa de pé',
};

export interface ResultSummary {
  headline: string;
  /** Como terminou, quanto durou e em quantos turnos. */
  detail: string;
  standings: { id: PlayerId; place: number; name: string; outcome: string; medal: string }[];
  moments: string[];
}

export function gameDuration({ startedAt, endedAt }: Pick<GameView, 'startedAt' | 'endedAt'>): string {
  const minutes = Math.max(1, Math.round(((endedAt ?? startedAt) - startedAt) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/** O que vale contar a quem não estava na mesa. Sem código de sala: o convite não vai junto com o resultado. */
export function summarize(game: GameView, moments: GameEvent[]): ResultSummary {
  const { standings, reason, winnerId } = game.result!;
  const medals = medalsOf(game);
  const turns = game.turn === 1 ? '1 turno' : `${game.turn} turnos`;
  return {
    headline: `${game.players[winnerId]!.name} venceu!`,
    detail: `${ENDINGS[reason]}, em ${gameDuration(game)} e ${turns}.`,
    standings: standings.map(({ playerId, place, netWorth }) => {
      const { name, status } = game.players[playerId]!;
      return {
        id: playerId,
        place,
        name,
        medal: medals[playerId]!.name,
        outcome: status === 'ACTIVE' ? formatMoney(netWorth) : status === 'BANKRUPT' ? 'Faliu' : 'Saiu',
      };
    }),
    moments: moments.flatMap((event) => describeEvent(event, game)?.text ?? []).slice(0, MOMENTS_SHOWN),
  };
}

export function resultText({ headline, detail, standings, moments }: ResultSummary): string {
  return [
    `${BRAND.name}: ${headline}`,
    detail,
    '',
    ...standings.map(({ place, name, outcome, medal }) => `${place}º ${name}: ${outcome} (${medal})`),
    ...(moments.length > 0 ? ['', ...moments.map((text) => `• ${text}`)] : []),
  ].join('\n');
}
