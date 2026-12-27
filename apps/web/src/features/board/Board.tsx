import { BOARD, CLASSIC, createRuleset } from '@rota/game-engine';
import type { BoardSpace, EconomyConfig, Money, PlayerId, PropertyId, PropertyState } from '@rota/shared';
import type { ReactNode } from 'react';
import { Panorama, type Hour } from '../../components/art/Panorama';
import { PawnLayer, type BoardPlayer } from './PawnLayer';
import { Tile } from './Tile';

const CLASSIC_ECONOMY = createRuleset(CLASSIC.rules).economy;

interface BoardProps {
  players: BoardPlayer[];
  positions: Record<PlayerId, number>;
  properties?: Record<PropertyId, PropertyState>;
  economy?: EconomyConfig;
  /** Se a Praça Livre desta mesa dá festa. */
  hasFestival?: boolean;
  /** O título em festa, que cobra em dobro. */
  festival?: PropertyId | null;
  /** Títulos com a placa "Vende-se". */
  forSale?: readonly PropertyId[];
  currentPlayerId?: PlayerId | null;
  highlight?: PropertyId | null;
  gliding?: boolean;
  /** A hora do cenário no centro. Sem ela, é dia. */
  hour?: Hour;
  /** Sem ele o tabuleiro é só ilustração. */
  onSelect?: (space: BoardSpace) => void;
  /** Conteúdo da praça central. */
  children?: ReactNode;
}

function amountOf(space: BoardSpace, economy: EconomyConfig): Money | null {
  if (space.kind === 'TAX') return economy.taxAmount;
  return space.kind === 'BONUS' ? economy.bonusAmount : null;
}

export function Board({
  players,
  positions,
  properties,
  economy = CLASSIC_ECONOMY,
  hasFestival = false,
  festival = null,
  forSale = [],
  currentPlayerId = null,
  highlight = null,
  gliding = false,
  hour,
  onSelect,
  children,
}: BoardProps) {
  return (
    <div className="tabuleiro">
      <div className="tabuleiro-grade">
        {BOARD.map((space) => {
          const property = 'propertyId' in space ? properties?.[space.propertyId] : undefined;
          const owner = property?.ownerId ? players.find((player) => player.id === property.ownerId) : undefined;
          return (
            <Tile
              key={space.id}
              space={space}
              property={property}
              owner={owner ?? null}
              amount={amountOf(space, economy)}
              isFestive={space.kind === 'FREE' ? hasFestival : 'propertyId' in space && space.propertyId === festival}
              isForSale={'propertyId' in space && forSale.includes(space.propertyId)}
              highlighted={highlight !== null && 'propertyId' in space && space.propertyId === highlight}
              onSelect={onSelect}
            />
          );
        })}
        <div className="tabuleiro-centro">
          <Panorama hour={hour} />
          {children}
        </div>
      </div>
      <PawnLayer players={players} positions={positions} currentPlayerId={currentPlayerId} gliding={gliding} />
    </div>
  );
}
