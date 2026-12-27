import type { BoardSpace } from '@rota/shared';
import type { ReactNode } from 'react';
import { useGame } from '../../hooks/useGame';
import { useClient } from '../../services/store';
import { Board } from '../board/Board';
import { hourOf } from '../board/hour';

/** O tabuleiro ligado à partida em tela e às animações em curso. */
export function TableBoard({ onSelect, children }: { onSelect: (space: BoardSpace) => void; children: ReactNode }) {
  const game = useGame();
  const positions = useClient((state) => state.scene.positions);
  const jailed = useClient((state) => state.scene.jailed);
  const highlight = useClient((state) => state.scene.highlight);
  const gliding = useClient((state) => state.scene.gliding);
  const players = game.order
    .map((id) => ({ ...game.players[id]!, jailed: jailed[id] === true }))
    .filter((player) => player.status === 'ACTIVE');
  return (
    <Board
      players={players}
      positions={positions}
      properties={game.properties}
      economy={game.ruleset.economy}
      hasFestival={game.ruleset.festival}
      festival={game.festival}
      forSale={game.forSale}
      currentPlayerId={game.phase === 'GAME_OVER' ? null : game.currentPlayerId}
      highlight={highlight}
      gliding={gliding}
      hour={hourOf(game.turn, game.order.length)}
      onSelect={onSelect}
    >
      {children}
    </Board>
  );
}
