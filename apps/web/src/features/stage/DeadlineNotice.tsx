import { actingPlayerId, timeLeft } from '@rota/game-engine';
import { useGame, useMyId } from '../../hooks/useGame';
import { useServerNow } from '../../hooks/useNow';
import { useClient } from '../../services/store';

/** Antes disto, o prazo só distrairia. */
const TURN_WARNING_MS = 30_000;
const IDLE_WARNING_MS = 60_000;

/** Quanto falta para o jogo concluir o turno (modo com tempo) ou para a mesa poder seguir sem quem não age. */
export function DeadlineNotice() {
  const game = useGame();
  const text = useDeadlineText();
  if (!text || game.phase === 'GAME_OVER') return null;
  return (
    <p role="timer" className="px-2 text-center text-sm leading-snug font-bold text-ouro">
      {text}
    </p>
  );
}

function useDeadlineText(): string | null {
  const game = useGame();
  const myId = useMyId();
  const now = useServerNow(500);
  const idleAt = useClient((state) => state.idleAt);
  const actingId = actingPlayerId(game);
  const acting = actingId ? game.players[actingId] : undefined;
  if (!acting) return null;
  const isMe = actingId === myId;

  const { turnTimer } = game;
  const left = turnTimer && turnTimer.runningSince !== null ? timeLeft(turnTimer, now) : Infinity;
  if (left <= TURN_WARNING_MS) {
    const seconds = `${Math.ceil(left / 1000)} s`;
    return isMe ? `Decida em ${seconds}, ou o jogo conclui o seu turno.` : `O jogo conclui o turno de ${acting.name} em ${seconds}.`;
  }

  // Também com relógio: quem deixa o jogo concluir os turnos seguidos chega aqui.
  if (!isMe || idleAt === null || idleAt - now > IDLE_WARNING_MS) return null;
  return idleAt > now
    ? `Faça uma jogada: em ${Math.ceil((idleAt - now) / 1000)} s a mesa poderá seguir sem você.`
    : 'A mesa já pode seguir sem você. Qualquer jogada recomeça a contagem.';
}
