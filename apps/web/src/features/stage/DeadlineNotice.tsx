import { useGame, useMyId } from '../../hooks/useGame';
import { useIsDesk } from '../../hooks/useMediaQuery';
import { useServerNow } from '../../hooks/useNow';
import { useClient } from '../../services/store';
import { deadlineText, matchEndText } from './deadline';

/** Quanto falta para o que acontece sozinho, perto da decisão e só quando está perto de acontecer. */
export function DeadlineNotice() {
  const game = useGame();
  const myId = useMyId();
  const now = useServerNow(500);
  const idleAt = useClient((state) => state.idleAt);
  // No celular o relógio da partida já está embaixo da decisão, e aqui falta espaço.
  const isDesk = useIsDesk();
  const text = deadlineText(game, myId, now, idleAt) ?? (isDesk ? matchEndText(game, now) : null);
  if (!text) return null;
  return (
    // No celular um painel alto empurra este aviso para cima do tabuleiro e dos saldos: sem fundo, ninguém o leria.
    <p
      role="timer"
      className="px-3 text-center text-sm leading-snug font-bold text-ouro max-mesa:rounded-lg max-mesa:border max-mesa:border-mesa-linha max-mesa:bg-mesa max-mesa:py-1"
    >
      {text}
    </p>
  );
}
