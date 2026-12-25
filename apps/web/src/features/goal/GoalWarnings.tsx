import type { PlayerId } from '@rota/shared';
import { useEffect, useRef } from 'react';
import { useGame, useMyId } from '../../hooks/useGame';
import { toast } from '../../services/store';
import { goalNews, playersAtGoal } from './goal';

/** Avisa quem chega à meta e quem sai dela: a mesa não pode descobrir isso junto com o fim da partida. */
export function GoalWarnings() {
  const game = useGame();
  const myId = useMyId();
  const seen = useRef<readonly PlayerId[] | null>(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = playersAtGoal(game);
    // Ao abrir a página, a bandeira no cartão já mostra. No fim, quem fala é a tela da vitória.
    if (before === null || game.phase === 'GAME_OVER') return;
    for (const text of goalNews(before, game, myId)) toast(text);
  }, [game, myId]);
  return null;
}
