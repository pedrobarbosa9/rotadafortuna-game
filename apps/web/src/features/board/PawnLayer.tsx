import type { PlayerId, PlayerState } from '@rota/shared';
import type { CSSProperties } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { pawnSpot } from './geometry';

export type BoardPlayer = Pick<PlayerState, 'id' | 'name' | 'color' | 'pawn' | 'jailed'>;

interface PawnLayerProps {
  players: BoardPlayer[];
  positions: Record<PlayerId, number>;
  currentPlayerId: PlayerId | null;
  gliding: boolean;
}

export function PawnLayer({ players, positions, currentPlayerId, gliding }: PawnLayerProps) {
  // Detidos e visitantes dividem a mesma casa, mas ficam em áreas separadas.
  const areaOf = (player: BoardPlayer): string => `${positions[player.id]}${player.jailed ? ':cela' : ''}`;

  return (
    <div className="camada-peoes" aria-hidden="true">
      {players.map((player) => {
        const position = positions[player.id];
        if (position === undefined) return null;
        const mates = players.filter((other) => areaOf(other) === areaOf(player));
        const spot = pawnSpot(position, mates.indexOf(player), mates.length, player.jailed);
        const style = {
          '--x': spot.x,
          '--y': spot.y,
          '--tamanho': spot.size,
          ...(gliding ? { '--passo': '600ms' } : {}),
        } as CSSProperties;
        return (
          <span
            key={player.id}
            className={`peao ${player.id === currentPlayerId ? 'peao-da-vez' : ''}`}
            style={style}
            data-peao={player.name}
            data-posicao={position}
          >
            <span className="peao-corpo">
              <PawnIcon pawn={player.pawn} color={player.color} className="size-full" />
            </span>
          </span>
        );
      })}
    </div>
  );
}
