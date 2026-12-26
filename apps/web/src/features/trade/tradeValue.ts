import { getProperty, getTitle } from '@rota/game-engine';
import type { GameView, Money, TradeSide } from '@rota/shared';

export const EMPTY_SIDE: TradeSide = { cash: 0, propertyIds: [], cardIds: [] };

export const isEmptySide = ({ cash, propertyIds, cardIds }: TradeSide): boolean => cash === 0 && propertyIds.length + cardIds.length === 0;

/** O preço da escritura, que todo mundo vê. Não diz se o negócio é bom: descobrir isso é parte do jogo. */
export const listPrice = (side: TradeSide): Money => side.propertyIds.reduce((sum, id) => sum + getTitle(id).price, 0);

export const hasMortgaged = (state: GameView, side: TradeSide): boolean =>
  side.propertyIds.some((id) => getProperty(state, id).mortgaged);
