import { BOARD, BOARD_SIZE, getTitle } from '@rota/game-engine';
import { formatMoneyShort, type BoardSpace, type PlayerId, type PropertyId, type PropertyState } from '@rota/shared';
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Buildings } from '../../components/art/Buildings';
import { MotifFill } from '../../components/art/Motif';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS, PLAYER_HEX } from '../../components/art/palette';
import { scrollBehavior } from '../../hooks/useMediaQuery';
import { CornerArt } from './Corner';
import { FestivalBadge, LongBunting } from './FestivalBadge';
import type { BoardPlayer } from './PawnLayer';
import { DECK_COLORS, iconOf } from './spaceIcons';

/** Até quantas casas de distância a faixa desliza em vez de saltar. */
const MAX_SLIDE = 2;
/** Casas repetidas em cada ponta: as do deslize mais as vizinhas que aparecem ao lado. */
const OVERLAP = MAX_SLIDE + 3;
const SPACES = Array.from(
  { length: BOARD_SIZE + OVERLAP * 2 },
  (_, index) => BOARD[(index - OVERLAP + BOARD_SIZE) % BOARD_SIZE]!,
);

interface RouteStripProps {
  players: BoardPlayer[];
  positions: Record<PlayerId, number>;
  properties: Record<PropertyId, PropertyState>;
  /** Se a Praça Livre desta mesa dá festa. */
  hasFestival: boolean;
  festival: PropertyId | null;
  forSale: readonly PropertyId[];
  /** Casa que fica no meio: onde está quem joga. */
  focus: number;
  onSelect: (space: BoardSpace) => void;
}

/** Os cantos têm a cor que têm no tabuleiro. */
const CORNER_COLORS: Partial<Record<BoardSpace['kind'], string>> = { START: '#f5b82e', JAIL: '#7d8db0', FREE: '#7cc490', GO_TO_JAIL: '#ee8a76' };

/** Cor da faixa: a do grupo, a do baralho, a do canto ou a da empresa. */
function bandColor(space: BoardSpace, groupId: string | null): string {
  if (groupId) return GROUP_COLORS[groupId]!;
  return space.kind === 'EVENT' ? DECK_COLORS[space.deck] : (CORNER_COLORS[space.kind] ?? 'var(--color-tinta)');
}

function centerOn(element: HTMLElement, index: number, behavior: ScrollBehavior): void {
  const item = element.children[index] as HTMLElement;
  element.scrollTo({ left: item.offsetLeft + item.offsetWidth / 2 - element.clientWidth / 2, behavior });
}

/**
 * O percurso visto de perto. No celular o anel do tabuleiro é pequeno demais para nomes, então o
 * centro vazio mostra as casas em volta do peão, legíveis. Acompanha o movimento e também rola
 * com o dedo, para consultar o resto do caminho sem sair da mesa.
 */
export function RouteStrip({ players, positions, properties, hasFestival, festival, forSale, focus, onSelect }: RouteStripProps) {
  const list = useRef<HTMLOListElement>(null);
  const shown = useRef<{ focus: number; index: number } | null>(null);

  // Ao girar a tela ou voltar do tabuleiro ampliado, as medidas mudam: centraliza de novo.
  useEffect(() => {
    const element = list.current!;
    const observer = new ResizeObserver(() => shown.current && centerOn(element, shown.current.index, 'instant'));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = list.current!;
    const scrollTo = (index: number, behavior: ScrollBehavior): void => centerOn(element, index, behavior);
    const home = focus + OVERLAP;
    const last = shown.current;
    if (!last) {
      shown.current = { focus, index: home };
      scrollTo(home, 'instant');
      return;
    }
    if (last.focus === focus) return;
    // Menor distância com sinal: do 39 para o 0 é um passo à frente, não 39 para trás.
    const half = BOARD_SIZE / 2;
    const step = ((focus - last.focus + half + BOARD_SIZE) % BOARD_SIZE) - half;
    let index = home;
    if (Math.abs(step) <= MAX_SLIDE) {
      // Estava em uma casa repetida: volta à original, idêntica, antes de seguir.
      if (last.index !== last.focus + OVERLAP) scrollTo(last.focus + OVERLAP, 'instant');
      index = last.focus + OVERLAP + step;
    }
    shown.current = { focus, index };
    scrollTo(index, scrollBehavior());
  }, [focus]);

  return (
    <ol ref={list} className="percurso" aria-label="Casas em volta de quem joga">
      {SPACES.map((space, index) => {
        const isCopy = index < OVERLAP || index >= BOARD_SIZE + OVERLAP;
        return (
          <li key={index} aria-hidden={isCopy || undefined}>
            <NearTile
              space={space}
              property={'propertyId' in space ? properties[space.propertyId] : undefined}
              hasFestival={hasFestival}
              isFestive={'propertyId' in space && space.propertyId === festival}
              isForSale={'propertyId' in space && forSale.includes(space.propertyId)}
              players={players}
              here={players.filter((player) => positions[player.id] === space.position)}
              isFocus={space.position === focus}
              isCopy={isCopy}
              onSelect={onSelect}
            />
          </li>
        );
      })}
    </ol>
  );
}

interface NearTileProps {
  space: BoardSpace;
  property: PropertyState | undefined;
  hasFestival: boolean;
  isFestive: boolean;
  isForSale: boolean;
  players: BoardPlayer[];
  here: BoardPlayer[];
  isFocus: boolean;
  isCopy: boolean;
  onSelect: (space: BoardSpace) => void;
}

function NearTile({ space, property, hasFestival, isFestive, isForSale, players, here, isFocus, isCopy, onSelect }: NearTileProps) {
  const title = 'propertyId' in space ? getTitle(space.propertyId) : null;
  const owner = property?.ownerId ? players.find((player) => player.id === property.ownerId) : undefined;
  const icon = iconOf(space);
  const groupId = title?.kind === 'LAND' ? title.groupId : null;
  const style = {
    '--grupo': bandColor(space, groupId),
    '--dono': owner ? PLAYER_HEX[owner.color] : 'transparent',
  } as CSSProperties;

  return (
    <button
      type="button"
      className={`percurso-casa ${isFocus ? 'percurso-foco' : ''} ${title?.kind === 'COMPANY' ? 'percurso-empresa' : ''} ${property?.mortgaged ? 'percurso-hipoteca' : ''}`}
      style={style}
      tabIndex={isCopy ? -1 : 0}
      data-percurso={isCopy ? undefined : space.id}
      onClick={() => onSelect(space)}
    >
      <span className="percurso-faixa">
        {groupId && <MotifFill groupId={groupId} />}
        {space.kind === 'FREE' && hasFestival && <LongBunting className="percurso-varal" />}
        {property && property.level > 0 && (
          <span className="relative">
            <Buildings level={property.level} size="3.4cqw" />
          </span>
        )}
      </span>
      {isFestive && !property?.mortgaged && <FestivalBadge />}
      <span className="percurso-corpo">
        <CornerArt kind={space.kind} />
        {icon && <icon.Icon className="percurso-icone" color={icon.color} strokeWidth={2.2} aria-hidden="true" />}
        <span className="percurso-nome">{space.name}</span>
        {property?.mortgaged ? (
          <span className="percurso-selo">Hipoteca</span>
        ) : (
          title && !owner && <span className="percurso-preco">{formatMoneyShort(title.price)}</span>
        )}
        {owner && <span className="percurso-preco">{owner.name}</span>}
        {isForSale && <span className="percurso-selo selo-venda">Vende-se</span>}
      </span>
      {here.length > 0 && (
        <span className="percurso-peoes">
          {here.map((player) => (
            <PawnIcon key={player.id} pawn={player.pawn} color={player.color} title={player.name} />
          ))}
        </span>
      )}
    </button>
  );
}
