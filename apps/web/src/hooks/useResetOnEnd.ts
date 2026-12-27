import { useState } from 'react';
import { useGame } from './useGame';

/** A partida acabou: o que estava aberto já não serve, e reapareceria no lugar do tabuleiro ao fechar a tela de fim. */
export function useResetOnEnd(reset: () => void): void {
  const isOver = useGame().phase === 'GAME_OVER';
  const [wasOver, setWasOver] = useState(isOver);
  if (isOver === wasOver) return;
  setWasOver(isOver);
  if (isOver) reset();
}
