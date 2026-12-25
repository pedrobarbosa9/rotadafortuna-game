import type { GameView, Money, PlayerId, PropertyId } from '@rota/shared';
import { getPlayer } from '../core/selectors';
import { BOARD_SIZE, getSpace } from '../data/board';
import { rentFor } from './rent';

const FACES = [1, 2, 3, 4, 5, 6];
/** Todas as combinações de dois dados. */
export const ROLL_WAYS = FACES.length ** 2;

export interface RollOutlook {
  /** Em quantas das combinações o peão para em um título que cobra. */
  ways: number;
  /** O aluguel mais caro ao alcance deste lançamento. Null se nenhum cobra. */
  worst: { propertyId: PropertyId; rent: Money } | null;
}

/**
 * O aluguel que o próximo lançamento pode custar, só com o que está à vista de todos. O que uma carta faria depois fica
 * de fora: a ordem delas é segredo, e o jogo não pode dar pista.
 */
export function rollOutlook(state: GameView, playerId: PlayerId): RollOutlook {
  const { position, jailed } = getPlayer(state, playerId);
  // Mais uma dupla leva à detenção sem andar.
  const isLastDouble = state.doublesCount + 1 >= state.ruleset.economy.doublesToJail;
  const outlook: RollOutlook = { ways: 0, worst: null };
  for (const first of FACES) {
    for (const second of FACES) {
      const isDouble = first === second;
      if (jailed ? !isDouble : isDouble && isLastDouble) continue;
      const sum = first + second;
      const space = getSpace((position + sum) % BOARD_SIZE);
      if (!('propertyId' in space) || state.properties[space.propertyId]!.ownerId === playerId) continue;
      const rent = rentFor(state, space.propertyId, sum);
      if (rent === 0) continue;
      outlook.ways += 1;
      if (rent > (outlook.worst?.rent ?? 0)) outlook.worst = { propertyId: space.propertyId, rent };
    }
  }
  return outlook;
}
