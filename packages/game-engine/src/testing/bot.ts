import type { GameAction, GameState, PlayerId, PropertyId } from '@rota/shared';
import { getPropertyActions, getTurnActions } from '../availableActions';
import { nextBotMove, raiseFunds, tradeSide as side, type BotMove } from '../bot';
import type { Rng } from '../core/rng';
import { activeOpponents, getPlayer, isActive, propertiesOf } from '../core/selectors';
import { getTitle } from '../data/titles';
import { contenders, minimumBid } from '../rules/auction';
import { actingPlayerId } from '../rules/permissions';
import { checkTradeTerms } from '../rules/trade';

export type { BotMove };

/** O mesmo bot do jogo, no lugar de todos. É ele que joga na simulação econômica. */
export function chooseBotMove(state: GameState, rng: Rng): BotMove {
  const move = nextBotMove(state, rng, { isBot: () => true });
  if (!move) throw new Error(`Sem decisão possível na fase ${state.phase}`);
  return move;
}

/** Dá o menor lance ou desiste, como o bot, mas aceita pagar qualquer valor até o preço. */
function bidOrPass(state: GameState, rng: Rng): BotMove {
  const candidates = contenders(state).filter((id) => id !== state.auction!.highestBid?.playerId);
  const playerId = candidates[rng.int(candidates.length)]!;
  const bid = minimumBid(state);
  const limit = Math.min(getTitle(state.auction!.propertyId).price, getPlayer(state, playerId).cash - 80_000);
  return { playerId, action: bid <= limit ? { type: 'BID', amount: bid } : { type: 'PASS_BID' } };
}

/**
 * Escolhe qualquer ação permitida, boa ou ruim. Serve para exercitar combinações de regras
 * que um jogador razoável não produziria.
 */
export function chooseRandomMove(state: GameState, rng: Rng): BotMove {
  const pick = <T>(items: readonly T[]): T => items[rng.int(items.length)]!;
  const trade = state.trades[0];
  if (trade && state.phase !== 'AUCTION' && rng.int(2) === 0) {
    return rng.int(2) === 0
      ? { playerId: trade.toId, action: { type: 'ACCEPT_TRADE', tradeId: trade.id, acknowledgeMortgages: true } }
      : { playerId: trade.fromId, action: { type: 'CANCEL_TRADE', tradeId: trade.id } };
  }
  if (state.phase === 'AUCTION') return bidOrPass(state, rng);

  const proposal = rng.int(6) === 0 ? randomTrade(state, rng) : null;
  if (proposal) return proposal;

  const playerId = actingPlayerId(state)!;
  const turn = getTurnActions(state, playerId);
  const options: GameAction[] = [];
  if (turn.roll.allowed) options.push({ type: 'ROLL' }, { type: 'ROLL' });
  if (turn.payBail.allowed) options.push({ type: 'PAY_BAIL' });
  if (turn.useJailPass.allowed) options.push({ type: 'USE_JAIL_PASS' });
  if (turn.buy.allowed) options.push({ type: 'BUY' }, { type: 'BUY' }, { type: 'BUY' });
  if (turn.declinePurchase.allowed) options.push({ type: 'DECLINE_PURCHASE' });
  if (turn.endTurn.allowed) options.push({ type: 'END_TURN' });
  if (turn.payDebt.allowed) options.push({ type: 'PAY_DEBT' });
  if (turn.declareBankruptcy.allowed) options.push({ type: 'DECLARE_BANKRUPTCY' });
  for (const propertyId of propertiesOf(state, playerId)) {
    const actions = getPropertyActions(state, playerId, propertyId);
    if (actions.build.allowed) options.push({ type: 'BUILD', propertyId }, { type: 'BUILD', propertyId });
    if (actions.sellBuilding.allowed) options.push({ type: 'SELL_BUILDING', propertyId });
    if (actions.mortgage.allowed) options.push({ type: 'MORTGAGE', propertyId });
    if (actions.redeem.allowed) options.push({ type: 'REDEEM', propertyId });
    const title = getTitle(propertyId);
    if (title.kind === 'LAND' && actions.sellBuilding.allowed && rng.int(4) === 0) {
      options.push({ type: 'LIQUIDATE_GROUP', groupId: title.groupId });
    }
  }
  // Um devedor pode só ter como saída liquidar um grupo, quando falta casa no estoque.
  if (options.length === 0) options.push(raiseFunds(state, playerId) ?? { type: 'DECLARE_BANKRUPTCY' });
  return { playerId, action: pick(options) };
}

function randomTrade(state: GameState, rng: Rng): BotMove | null {
  const actives = state.order.filter((id) => isActive(state, id));
  const fromId = actives[rng.int(actives.length)]!;
  const toId = activeOpponents(state, fromId)[0]!.id;
  const some = (id: PlayerId): PropertyId[] => propertiesOf(state, id).filter(() => rng.int(3) === 0);
  const offer = side(rng.int(5) * 10_000, some(fromId));
  const request = side(rng.int(5) * 10_000, some(toId));
  if (state.trades.length >= 2 || checkTradeTerms(state, { fromId, toId, offer, request })) return null;
  return { playerId: fromId, action: { type: 'PROPOSE_TRADE', toId, offer, request, acknowledgeMortgages: true } };
}
