import type { DeckId } from '@rota/shared';
import { BOARD, BOARD_SIZE, JAIL_POSITION, nextCompanyPosition } from '../data/board';
import { CARDS } from '../data/cards';

/** Quantas das 36 combinações dão cada soma. */
export const WAYS: readonly number[] = Array.from({ length: 13 }, (_, sum) => (sum < 2 ? 0 : 6 - Math.abs(7 - sum)));
/** As duplas dão outra jogada: um turno tem um pouco mais do que um lançamento. */
const ROLLS_PER_TURN = 1.19;

/** Para onde a carta leva o peão, se leva. */
function destinationsOf(deck: DeckId, from: number): number[] {
  return CARDS.filter((card) => card.deck === deck).map(({ effect }) => {
    switch (effect.type) {
      case 'ADVANCE_TO':
        return effect.position;
      case 'ADVANCE_TO_NEAREST_COMPANY':
        return nextCompanyPosition(from);
      case 'MOVE_BACK':
        return (from - effect.steps + BOARD_SIZE) % BOARD_SIZE;
      case 'GO_TO_JAIL':
        return JAIL_POSITION;
      default:
        return from;
    }
  });
}

/** Espalha a chance de parar em uma casa pelo que ela faz: carta que leva a outro lugar, ida à detenção. */
function settleOn(position: number, chance: number, stops: number[], rests: number[]): void {
  stops[position]! += chance;
  const space = BOARD[position]!;
  if (space.kind === 'GO_TO_JAIL') rests[JAIL_POSITION]! += chance;
  else if (space.kind !== 'EVENT') rests[position]! += chance;
  else {
    const targets = destinationsOf(space.deck, position);
    for (const target of targets) {
      if (target !== position) stops[target]! += chance / targets.length;
      rests[target]! += chance / targets.length;
    }
  }
}

/**
 * Com que frequência uma pessoa para em cada casa, por turno, depois de muitas voltas. Não é a mesma para todas: a
 * detenção e as cartas juntam gente nas casas logo à frente delas. Sai só dos dados do tabuleiro.
 */
function measureStops(): readonly number[] {
  let at: number[] = Array.from({ length: BOARD_SIZE }, () => 1 / BOARD_SIZE);
  let stops: number[] = [];
  for (let round = 0; round < 60; round++) {
    stops = Array.from({ length: BOARD_SIZE }, () => 0);
    const rests = Array.from({ length: BOARD_SIZE }, () => 0);
    at.forEach((chance, from) =>
      WAYS.forEach((ways, sum) => {
        if (ways > 0) settleOn((from + sum) % BOARD_SIZE, (chance * ways) / 36, stops, rests);
      }),
    );
    at = rests;
  }
  return stops.map((chance) => chance * ROLLS_PER_TURN);
}

let measured: readonly number[] | null = null;
export const stopsPerTurn = (position: number): number => (measured ??= measureStops())[position]!;
