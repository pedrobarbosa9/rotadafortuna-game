import type { GameAction, GameState, PlayerId, PropertyId, TradeSide } from '@rota/shared';
import { getPropertyActions, getTurnActions } from '../availableActions';
import type { Rng } from '../core/rng';
import {
  activeOpponents,
  getPlayer,
  isBlockedByBuildings,
  isActive,
  propertiesOf,
  redeemCost,
} from '../core/selectors';
import { GROUPS, getTitle, landsOfGroup } from '../data/titles';
import { contenders, minimumBid } from '../rules/auction';
import { mustPayBail } from '../rules/jail';
import { actingPlayerId } from '../rules/permissions';
import { checkTradeTerms } from '../rules/trade';

export interface BotMove {
  playerId: PlayerId;
  action: GameAction;
}

const side = (cash = 0, propertyIds: PropertyId[] = []): TradeSide => ({ cash, propertyIds, cardIds: [] });

/** Reserva que o bot tenta manter em caixa. */
const CASH_CUSHION = 250_000;

/**
 * Jogador automático usado em testes e na simulação econômica. Joga de forma razoável
 * (compra, completa grupos, constrói, levanta dinheiro), não ótima.
 */
export function chooseBotMove(state: GameState, rng: Rng): BotMove {
  const answer = answerTrade(state);
  if (answer) return answer;
  if (state.phase === 'AUCTION') return bidOrPass(state, rng);

  const playerId = actingPlayerId(state);
  if (!playerId) throw new Error(`Sem decisão possível na fase ${state.phase}`);
  const act = (action: GameAction): BotMove => ({ playerId, action });
  const { cash } = getPlayer(state, playerId);
  const turn = getTurnActions(state, playerId);

  switch (state.phase) {
    case 'DEBT_RESOLUTION':
      if (turn.payDebt.allowed) return act({ type: 'PAY_DEBT' });
      return act(raiseFunds(state, playerId) ?? { type: 'DECLARE_BANKRUPTCY' });
    case 'WAITING_FOR_PURCHASE_DECISION':
      return act(turn.buy.allowed && wantsToBuy(state, playerId) ? { type: 'BUY' } : { type: 'DECLINE_PURCHASE' });
    case 'JAIL_DECISION':
      if (turn.useJailPass.allowed) return act({ type: 'USE_JAIL_PASS' });
      if (mustPayBail(state, playerId) || (cash > CASH_CUSHION && rng.int(2) === 0)) return act({ type: 'PAY_BAIL' });
      return act({ type: 'ROLL' });
    case 'WAITING_FOR_ROLL':
      return act({ type: 'ROLL' });
    default:
      return act(invest(state, playerId, rng) ?? { type: 'END_TURN' });
  }
}

function wantsToBuy(state: GameState, playerId: PlayerId): boolean {
  const { price } = getTitle(state.pendingPurchase!);
  return getPlayer(state, playerId).cash - price >= 80_000;
}

function raiseFunds(state: GameState, playerId: PlayerId): GameAction | null {
  const ids = propertiesOf(state, playerId);
  const toMortgage = ids.find((id) => getPropertyActions(state, playerId, id).mortgage.allowed);
  if (toMortgage) return { type: 'MORTGAGE', propertyId: toMortgage };
  const toSell = ids.find((id) => getPropertyActions(state, playerId, id).sellBuilding.allowed);
  if (toSell) return { type: 'SELL_BUILDING', propertyId: toSell };
  const built = ids.find((id) => isBlockedByBuildings(state, id));
  const title = built ? getTitle(built) : null;
  return title?.kind === 'LAND' ? { type: 'LIQUIDATE_GROUP', groupId: title.groupId } : null;
}

function invest(state: GameState, playerId: PlayerId, rng: Rng): GameAction | null {
  const ids = propertiesOf(state, playerId);
  const { cash } = getPlayer(state, playerId);

  const toBuild = ids.find((id) => {
    const title = getTitle(id);
    if (title.kind !== 'LAND' || cash - title.buildCost < CASH_CUSHION) return false;
    return getPropertyActions(state, playerId, id).build.allowed;
  });
  if (toBuild) return { type: 'BUILD', propertyId: toBuild };

  const toRedeem = ids.find(
    (id) => cash - redeemCost(state, id) > CASH_CUSHION * 2 && getPropertyActions(state, playerId, id).redeem.allowed,
  );
  if (toRedeem) return { type: 'REDEEM', propertyId: toRedeem };

  return rng.int(3) === 0 ? proposeGroupCompletion(state, playerId) : null;
}

/** Tenta comprar a peça que falta em um grupo, pagando acima do preço de tabela. */
function proposeGroupCompletion(state: GameState, playerId: PlayerId): GameAction | null {
  if (state.trades.some((trade) => trade.fromId === playerId)) return null;
  for (const group of GROUPS) {
    const lands = landsOfGroup(group.id);
    const missing = lands.filter((land) => state.properties[land.id]!.ownerId !== playerId);
    if (missing.length !== 1 || lands.length === missing.length) continue;
    const land = missing[0]!;
    const toId = state.properties[land.id]!.ownerId;
    if (!toId || state.properties[land.id]!.mortgaged) continue;
    const offer = side(land.price * 2);
    const request = side(0, [land.id]);
    if (getPlayer(state, playerId).cash - offer.cash < CASH_CUSHION) continue;
    if (checkTradeTerms(state, { fromId: playerId, toId, offer, request })) continue;
    return { type: 'PROPOSE_TRADE', toId, offer, request, acknowledgeMortgages: true };
  }
  return null;
}

function answerTrade(state: GameState): BotMove | null {
  const trade = state.trades[0];
  if (!trade || state.phase === 'AUCTION' || state.phase === 'GAME_OVER') return null;
  const asked = trade.request.propertyIds.reduce((sum, id) => sum + getTitle(id).price, 0);
  const needsCash = getPlayer(state, trade.toId).cash < 600_000;
  return {
    playerId: trade.toId,
    action:
      trade.offer.cash >= asked * 1.5 && needsCash
        ? { type: 'ACCEPT_TRADE', tradeId: trade.id, acknowledgeMortgages: true }
        : { type: 'DECLINE_TRADE', tradeId: trade.id },
  };
}

function bidOrPass(state: GameState, rng: Rng): BotMove {
  const auction = state.auction!;
  const candidates = contenders(state).filter((id) => id !== auction.highestBid?.playerId);
  const playerId = candidates[rng.int(candidates.length)]!;
  const bid = minimumBid(state);
  const limit = Math.min(getTitle(auction.propertyId).price, getPlayer(state, playerId).cash - 80_000);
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
