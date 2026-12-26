import { BOARD, CLASSIC, createRuleset } from '@rota/game-engine';
import type { BoardSpace, EconomyConfig, GroupId, Money, PlayerId, PropertyId, PropertyState } from '@rota/shared';
import type { ReactNode } from 'react';
import { PawnLayer, type BoardPlayer } from './PawnLayer';
import { Tile } from './Tile';
import { isFestive } from './festive';

const CLASSIC_ECONOMY = createRuleset(CLASSIC.rules).economy;

interface BoardProps {
  players: BoardPlayer[];
  positions: Record<PlayerId, number>;
  properties?: Record<PropertyId, PropertyState>;
  economy?: EconomyConfig;
  /** O que há na Praça Livre. Null na mesa sem prêmio. */
  squarePrize?: Money | null;
  /** O grupo que cobra em dobro. Null na mesa sem festa. */
  festivalGroup?: GroupId | null;
  /** Títulos com a placa "Vende-se". */
  forSale?: readonly PropertyId[];
  currentPlayerId?: PlayerId | null;
  highlight?: PropertyId | null;
  gliding?: boolean;
  /** Sem ele o tabuleiro é só ilustração. */
  onSelect?: (space: BoardSpace) => void;
  /** Conteúdo da praça central. */
  children?: ReactNode;
}

function amountOf(space: BoardSpace, economy: EconomyConfig, squarePrize: Money | null): Money | null {
  if (space.kind === 'TAX') return economy.taxAmount;
  if (space.kind === 'FREE') return squarePrize;
  return space.kind === 'BONUS' ? economy.bonusAmount : null;
}

export function Board({
  players,
  positions,
  properties,
  economy = CLASSIC_ECONOMY,
  squarePrize = null,
  festivalGroup = null,
  forSale = [],
  currentPlayerId = null,
  highlight = null,
  gliding = false,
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
              amount={amountOf(space, economy, squarePrize)}
              isFestive={'propertyId' in space && isFestive(space.propertyId, festivalGroup)}
              isForSale={'propertyId' in space && forSale.includes(space.propertyId)}
              highlighted={highlight !== null && 'propertyId' in space && space.propertyId === highlight}
              onSelect={onSelect}
            />
          );
        })}
        <div className="tabuleiro-centro">
          <svg className="absolute inset-0 size-full" aria-hidden="true">
            <rect width="100%" height="100%" fill="url(#motivo-calcada)" />
          </svg>
          {children}
        </div>
      </div>
      <PawnLayer players={players} positions={positions} currentPlayerId={currentPlayerId} gliding={gliding} />
    </div>
  );
}
