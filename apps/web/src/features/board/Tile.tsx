import { getTitle } from '@rota/game-engine';
import { formatMoneyShort, type BoardSpace, type Money, type PlayerState, type PropertyState } from '@rota/shared';
import { Tag } from 'lucide-react';
import { memo, type CSSProperties } from 'react';
import { Buildings, HotelIcon, HouseIcon, buildingLabel } from '../../components/art/Buildings';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS, PLAYER_HEX } from '../../components/art/palette';
import { FestivalBadge } from './FestivalBadge';
import { cellOf } from './geometry';
import { CornerContent } from './Corner';
import { iconOf } from './spaceIcons';

type Owner = Pick<PlayerState, 'name' | 'color' | 'pawn'>;

interface TileProps {
  space: BoardSpace;
  property?: PropertyState;
  owner: Owner | null;
  /** Valor das casas financeiras, conforme a economia da partida. */
  amount: Money | null;
  /** O título está em festa, com aluguel em dobro, ou é a praça de onde ela sai. */
  isFestive: boolean;
  /** O dono pôs a placa "Vende-se". */
  isForSale: boolean;
  highlighted: boolean;
  onSelect?: (space: BoardSpace) => void;
}

const CORNER_CLASS: Partial<Record<BoardSpace['kind'], string>> = {
  START: 'tile-inicio',
  JAIL: 'tile-detencao',
  FREE: 'tile-praca',
  GO_TO_JAIL: 'tile-va',
};

/** Papel tingido de leve para cartas e empresas. */
function paperOf(space: BoardSpace): string {
  if (space.kind === 'COMPANY') return 'tile-papel-empresa';
  if (space.kind === 'EVENT') return space.deck === 'OPORTUNIDADE' ? 'tile-papel-sorte' : 'tile-papel-azar';
  return '';
}

function caption(space: BoardSpace, amount: Money | null): string | null {
  if ('propertyId' in space) return formatMoneyShort(getTitle(space.propertyId).price);
  if (amount === null) return null;
  return `${space.kind === 'TAX' ? 'paga' : 'recebe'} ${formatMoneyShort(amount)}`;
}

function describe({ space, property, owner, amount, isFestive, isForSale }: Omit<TileProps, 'highlighted'>): string {
  const parts = [space.name];
  if ('propertyId' in space) {
    const title = getTitle(space.propertyId);
    parts.push(title.kind === 'LAND' ? `${title.city}, ${title.state}` : title.sector);
    parts.push(owner ? `pertence a ${owner.name}` : `livre, custa ${formatMoneyShort(title.price)}`);
    if (property?.mortgaged) parts.push('hipotecada');
    if (property && property.level > 0) parts.push(buildingLabel(property.level));
    if (isFestive) parts.push('em festa, aluguel em dobro');
    if (isForSale) parts.push('com a placa Vende-se');
  } else {
    const text = caption(space, amount);
    if (text) parts.push(text);
    if (isFestive) parts.push('quem para aqui leva a festa para um título');
  }
  return parts.join(', ');
}

/** Uma casa do tabuleiro. Só recebe dados e avisa o toque; não conhece regras nem rede. */
export const Tile = memo(function Tile({ space, property, owner, amount, isFestive, isForSale, highlighted, onSelect }: TileProps) {
  const { row, column, side, isCorner } = cellOf(space.position);
  const title = 'propertyId' in space ? getTitle(space.propertyId) : null;
  const groupId = title?.kind === 'LAND' ? title.groupId : null;
  const icon = iconOf(space);

  const className = [
    'tile',
    isCorner ? `tile-canto ${CORNER_CLASS[space.kind] ?? ''}` : `tile-${side}`,
    paperOf(space),
    property?.mortgaged ? 'tile-hipoteca' : '',
    isFestive && !isCorner ? 'tile-festa' : '',
    highlighted ? 'tile-destaque' : '',
  ].join(' ');
  const style = {
    gridArea: `${row} / ${column}`,
    ...(groupId ? { '--grupo': GROUP_COLORS[groupId] } : {}),
    ...(owner ? { '--dono': PLAYER_HEX[owner.color] } : {}),
  } as CSSProperties;

  const content = isCorner ? (
    <CornerContent space={space} isFestive={isFestive} />
  ) : (
    <>
      {owner && (
        <span className="tile-dono">
          <PawnIcon pawn={owner.pawn} color={owner.color} bare />
        </span>
      )}
      <span className="tile-corpo">
        {icon && <icon.Icon className="tile-icone" color={icon.color} strokeWidth={2.2} aria-hidden="true" />}
        <span className="tile-nome">{space.name}</span>
        {title?.kind === 'LAND' && <span className="tile-uf">{title.state}</span>}
        {isFestive && !property?.mortgaged && <span className="tile-selo-mini tile-selo-festa">2×</span>}
        {property?.mortgaged ? (
          <>
            <span className="tile-selo">hipoteca</span>
            <span className="tile-selo-mini">H</span>
          </>
        ) : (
          !owner && <span className="tile-preco">{caption(space, amount)}</span>
        )}
        {isForSale && <span className="tile-selo selo-venda">vende-se</span>}
      </span>
      {isForSale && (
        <span className="tile-selo-mini selo-venda">
          <Tag aria-hidden="true" />
        </span>
      )}
      {isFestive && !property?.mortgaged && <FestivalBadge />}
      {groupId && (
        <span className="tile-faixa">
          <MotifFill groupId={groupId} opacity={property && property.level > 0 ? 0 : undefined} />
          {property && property.level > 0 && (
            <>
              <span className="tile-casas">
                <Buildings level={property.level} size={side === 'topo' || side === 'base' ? '1.85cqw' : '1.75cqw'} />
              </span>
              <span className="tile-casas-mini">
                {property.level === 5 ? (
                  <HotelIcon />
                ) : (
                  <>
                    <HouseIcon />
                    {property.level}
                  </>
                )}
              </span>
            </>
          )}
        </span>
      )}
    </>
  );

  if (!onSelect) {
    return (
      <div className={className} style={style}>
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={className}
      style={style}
      aria-label={describe({ space, property, owner, amount, isFestive, isForSale })}
      data-casa={space.id}
      onClick={() => onSelect(space)}
    >
      {content}
    </button>
  );
});
