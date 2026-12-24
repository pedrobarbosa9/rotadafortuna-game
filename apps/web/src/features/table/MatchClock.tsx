import { timeLeft } from '@rota/game-engine';
import type { Timer } from '@rota/shared';
import { Timer as TimerIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useGame, useIsReplay, useMyId } from '../../hooks/useGame';
import { useServerNow } from '../../hooks/useNow';
import { toast } from '../../services/store';
import { standingText } from '../ending/ending';
import { clockText, isEnding, isPaused, warningBetween } from './clockTime';

/** Quanto resta da partida com tempo. */
export function MatchClock({ timer }: { timer: Timer }) {
  const isReplay = useIsReplay();
  const left = timeLeft(timer, useServerNow(500));
  return (
    <span className={`flex items-center gap-1.5 ${isEnding(left) ? 'text-ouro' : ''}`}>
      <TimerIcon className="size-4" aria-hidden="true" />
      <span className="dinheiro text-base">{clockText(left)}</span>
      {isPaused(timer) && !isReplay && 'em pausa'}
    </span>
  );
}

/**
 * O mesmo, no lugar do ícone de um botão do celular, onde a sala fica em uma janela. Quem ouve a tela não o recebe a
 * cada segundo: o tempo está escrito dentro da janela, e os avisos do fim são lidos.
 */
export function MiniClock({ timer }: { timer: Timer }) {
  const isReplay = useIsReplay();
  const left = timeLeft(timer, useServerNow(500));
  const color = isPaused(timer) && !isReplay ? 'opacity-60' : isEnding(left) ? 'text-ouro' : '';
  return (
    <span className={`dinheiro h-5 text-base leading-5 ${color}`} aria-hidden="true" data-relogio>
      {clockText(left)}
    </span>
  );
}

/** Avisa que o fim se aproxima. Quem olha só o tabuleiro descobriria que a partida acabou quando ela já tivesse acabado. */
export function EndWarnings() {
  const game = useGame();
  const myId = useMyId();
  const now = useServerNow(1_000);
  const left = game.clock && timeLeft(game.clock, now);
  const seen = useRef<number | null>(null);
  useEffect(() => {
    const minutes = warningBetween(seen.current, left);
    seen.current = left;
    if (minutes === null) return;
    const standing = game.players[myId]?.status === 'ACTIVE' ? standingText(game, myId) : 'Vence o maior patrimônio.';
    toast(`${minutes === 1 ? 'Falta 1 minuto' : `Faltam ${minutes} minutos`} para a partida acabar. ${standing}`);
  }, [left, game, myId]);
  return null;
}
