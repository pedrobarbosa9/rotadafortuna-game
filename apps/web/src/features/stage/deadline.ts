import { actingPlayerId, timeLeft } from '@rota/game-engine';
import type { GameView, PlayerId, Timer } from '@rota/shared';

/** Antes disto, o prazo só distrairia. */
const TURN_WARNING_MS = 30_000;
const MATCH_WARNING_MS = 60_000;
const IDLE_WARNING_MS = 60_000;

const remaining = (timer: Timer | null, now: number): number => (timer && timer.runningSince !== null ? timeLeft(timer, now) : Infinity);
const seconds = (ms: number): string => `${Math.ceil(ms / 1000)} s`;

/** O último minuto da partida com tempo, a não ser que o prazo de alguém acabe antes: aí `deadlineText` fala. */
export function matchEndText(game: GameView, now: number): string | null {
  const left = remaining(game.clock, now);
  return game.phase === 'GAME_OVER' || left > MATCH_WARNING_MS ? null : `A partida acaba em ${seconds(left)}.`;
}

/** O que está para acontecer sozinho: o jogo concluir o turno, ou a mesa poder seguir sem quem não age. */
export function deadlineText(game: GameView, myId: PlayerId, now: number, idleAt: number | null): string | null {
  if (game.phase === 'GAME_OVER') return null;
  const actingId = actingPlayerId(game);
  if (actingId === null) return null;
  const isMe = actingId === myId;
  const turnLeft = remaining(game.turnTimer, now);
  // Se a partida acaba antes, o turno não chega a ser concluído.
  if (turnLeft <= TURN_WARNING_MS && turnLeft < remaining(game.clock, now)) {
    return isMe
      ? `Decida em ${seconds(turnLeft)}, ou o jogo conclui o seu turno.`
      : `O jogo conclui o turno de ${game.players[actingId]!.name} em ${seconds(turnLeft)}.`;
  }
  // Também com relógio: quem deixa o jogo concluir os turnos seguidos chega aqui.
  if (!isMe || idleAt === null || idleAt - now > IDLE_WARNING_MS) return null;
  return idleAt > now
    ? `Faça uma jogada: em ${seconds(idleAt - now)} a mesa poderá seguir sem você.`
    : 'A mesa já pode seguir sem você. Qualquer jogada recomeça a contagem.';
}
