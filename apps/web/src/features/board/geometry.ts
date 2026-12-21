import { BOARD_SIZE, JAIL_POSITION } from '@rota/game-engine';

/**
 * Medidas da grade de board.css, em cqw (1% da largura do tabuleiro). Os cantos são frações de uma casa, e a cela,
 * do canto. Um teste lê o CSS e acusa se os dois se separarem: os peões flutuariam fora das casas.
 */
export const GRID = { padding: 0.7, gap: 0.22, corner: 1.55, cell: 0.7 } as const;
const { padding: PADDING, gap: GAP, corner: CORNER_FR } = GRID;
const UNIT = (100 - PADDING * 2 - GAP * 10) / (CORNER_FR * 2 + 9);
const CORNER = UNIT * CORNER_FR;

export type Side = 'topo' | 'direita' | 'base' | 'esquerda';

export interface Cell {
  row: number;
  column: number;
  side: Side;
  isCorner: boolean;
}

/** O percurso começa no canto superior esquerdo e segue no sentido horário. */
export function cellOf(position: number): Cell {
  const isCorner = position % 10 === 0;
  const step = position % 10;
  if (position <= 10) return { row: 1, column: position + 1, side: 'topo', isCorner };
  if (position < 20) return { row: step + 1, column: 11, side: 'direita', isCorner };
  if (position <= 30) return { row: 11, column: 31 - position, side: 'base', isCorner };
  return { row: 11 - step, column: 1, side: 'esquerda', isCorner };
}

const trackStart = (index: number): number =>
  index === 1 ? PADDING : PADDING + CORNER + GAP + (index - 2) * (UNIT + GAP);
const trackSize = (index: number): number => (index === 1 || index === 11 ? CORNER : UNIT);

export interface Point {
  x: number;
  y: number;
}
export interface PawnSpot extends Point {
  size: number;
}
interface Rect extends Point {
  width: number;
  height: number;
}

const spread = (index: number, total: number): number => (index + 0.5) / total;

/**
 * Lugar em uma casa lateral. `along` corre junto à borda; `depth` vai da borda externa (0) ao
 * centro da mesa (1). Os peões começam perto do centro, para o nome da casa continuar legível.
 */
function laneSpot(index: number, count: number): { along: number; depth: number; size: number } {
  if (count === 1) return { along: 0.5, depth: 0.95, size: 5.2 };
  const along = index % 2 === 0 ? 0.26 : 0.74;
  const lane = Math.floor(index / 2);
  if (count <= 4) return { along, depth: 0.9 - lane * 0.44, size: 4.1 };
  return { along, depth: 0.84 - lane * 0.31, size: 3.6 };
}

function alongSide(side: Side, rect: Rect, along: number, depth: number): Point {
  const { x, y, width, height } = rect;
  switch (side) {
    case 'topo':
      return { x: x + width * along, y: y + height * depth };
    case 'base':
      return { x: x + width * along, y: y + height * (1 - depth) };
    case 'direita':
      return { x: x + width * (1 - depth), y: y + height * along };
    case 'esquerda':
      return { x: x + width * depth, y: y + height * along };
  }
}

/** Calçada em L em volta da cela: primeiro a lateral, depois o topo. */
function visitorSpot(index: number, { x, y, width, height }: Rect): PawnSpot {
  return index < 3
    ? { x: x + width * 0.85, y: y + height * (0.82 - index * 0.29), size: 3.6 }
    : { x: x + width * (0.56 - (index - 3) * 0.28), y: y + height * 0.14, size: 3.2 };
}

/** Centro do peão `index` entre `count` ocupantes da mesma casa. */
export function pawnSpot(position: number, index: number, count: number, jailed: boolean): PawnSpot {
  const { row, column, side, isCorner } = cellOf(position % BOARD_SIZE);
  const rect: Rect = { x: trackStart(column), y: trackStart(row), width: trackSize(column), height: trackSize(row) };
  if (!isCorner) {
    const { along, depth, size } = laneSpot(index, count);
    return { ...alongSide(side, rect, along, depth), size };
  }
  if (position === JAIL_POSITION && !jailed) return visitorSpot(index, rect);

  // Nos cantos há espaço para uma grade; detidos ocupam só a área da cela.
  // Os últimos 10% da altura são o letreiro.
  const cell = { ...rect, y: rect.y + rect.height * (1 - GRID.cell), width: rect.width * GRID.cell, height: rect.height * (GRID.cell - 0.1) };
  const area = jailed ? cell : rect;
  const columns = Math.min(count, count > 4 ? 3 : 2);
  const rows = Math.ceil(count / columns);
  return {
    x: area.x + area.width * spread(index % columns, columns),
    y: area.y + area.height * spread(Math.floor(index / columns), rows),
    size: count === 1 ? 5.2 : jailed || count > 4 ? 3.8 : 4.6,
  };
}
