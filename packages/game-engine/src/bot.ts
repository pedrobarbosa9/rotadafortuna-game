import type { GameAction, GameView, Money, PlayerId, PropertyId, Trade, TradeSide } from '@rota/shared';
import { getPropertyActions, getTurnActions } from './availableActions';
import type { Rng } from './core/rng';
import { activePlayers, getPlayer, hasReachedGoal, isBlockedByBuildings, propertiesOf, redeemCost } from './core/selectors';
import { GROUPS, getTitle, landsOfGroup } from './data/titles';
import { contenders, minimumBid } from './rules/auction';
import { mustPayBail } from './rules/jail';
import { actingPlayerId } from './rules/permissions';
import { checkTradeTerms } from './rules/trade';
import { sideValue, tradeEstimate } from './rules/valuation';

export interface BotMove {
  playerId: PlayerId;
  action: GameAction;
}

export interface BotTable {
  /** Por quem o bot decide. Os outros são gente, e ele espera por eles. */
  isBot: (playerId: PlayerId) => boolean;
  /** Se ele está no lugar de uma pessoa que pode voltar. Aí não negocia: uma troca não tem volta. */
  isStandIn?: (playerId: PlayerId) => boolean;
  /** Se ele pode pedir este terreno ao dono agora. Serve para não insistir com quem já recusou. */
  mayOffer?: (fromId: PlayerId, propertyId: PropertyId) => boolean;
}

export const tradeSide = (cash: Money = 0, propertyIds: PropertyId[] = []): TradeSide => ({ cash, propertyIds, cardIds: [] });

/** Reserva que o bot tenta manter em caixa. */
const CASH_CUSHION = 250_000;
/** Com menos que isto ele precisa de dinheiro, e vende por um preço justo. Com mais, só por um bom. */
const COMFORTABLE_CASH = 600_000;
const MINIMUM_CASH = 80_000;

/**
 * O que um bot faz agora, ou null se a mesa espera por gente. Joga de forma razoável: compra, completa grupos,
 * constrói e levanta dinheiro. Não faz contraproposta nem dá lance acima do preço de tabela.
 *
 * Recebe `GameView`, que não tem a ordem dos baralhos: ele sabe o mesmo que qualquer pessoa na mesa. Só consulta as
 * regras; quem executa é `applyAction`, como para todo mundo.
 */
export function nextBotMove(state: GameView, rng: Rng, table: BotTable): BotMove | null {
  if (state.phase === 'GAME_OVER') return null;
  const vote = agreeToEnd(state, table);
  if (vote) return vote;
  if (state.phase === 'AUCTION') return bidOrPass(state, rng, table);
  const trade = state.trades.find(({ toId }) => table.isBot(toId));
  if (trade) return answerTrade(state, trade, table);

  const playerId = actingPlayerId(state);
  if (!playerId || !table.isBot(playerId)) return null;
  const act = (action: GameAction): BotMove => ({ playerId, action });
  const { cash } = getPlayer(state, playerId);
  const turn = getTurnActions(state, playerId);

  switch (state.phase) {
    case 'DEBT_RESOLUTION':
      return act(settleDebt(state, playerId));
    case 'WAITING_FOR_PURCHASE_DECISION':
      return act(turn.buy.allowed && wantsToBuy(state, playerId) ? { type: 'BUY' } : { type: 'DECLINE_PURCHASE' });
    case 'JAIL_DECISION':
      if (turn.useJailPass.allowed) return act({ type: 'USE_JAIL_PASS' });
      if (mustPayBail(state, playerId)) return act({ type: 'PAY_BAIL' });
      // A mesa pode escolher uma fiança maior que a reserva dele.
      if (cash > CASH_CUSHION && rng.int(2) === 0 && turn.payBail.allowed) return act({ type: 'PAY_BAIL' });
      return act({ type: 'ROLL' });
    case 'WAITING_FOR_ROLL':
      return act({ type: 'ROLL' });
    default:
      return act(invest(state, playerId, rng, table) ?? { type: 'END_TURN' });
  }
}

/**
 * A saída mais simples de cada situação, para o caso de a jogada escolhida ser recusada. Não deveria acontecer, mas uma
 * mesa parada esperando um bot não teria como seguir.
 */
export function plainBotMove(state: GameView, table: BotTable): BotMove | null {
  const { isBot } = table;
  const vote = agreeToEnd(state, table);
  if (vote) return vote;
  if (state.phase === 'AUCTION') {
    const playerId = contenders(state).find((id) => isBot(id) && id !== state.auction!.highestBid?.playerId);
    return playerId ? { playerId, action: { type: 'PASS_BID' } } : null;
  }
  const trade = state.trades.find(({ toId }) => isBot(toId));
  if (trade) return { playerId: trade.toId, action: { type: 'DECLINE_TRADE', tradeId: trade.id } };
  const playerId = actingPlayerId(state);
  if (!playerId || !isBot(playerId)) return null;
  switch (state.phase) {
    case 'DEBT_RESOLUTION':
      return { playerId, action: settleDebt(state, playerId) };
    case 'JAIL_DECISION':
      return { playerId, action: { type: mustPayBail(state, playerId) ? 'PAY_BAIL' : 'ROLL' } };
    case 'WAITING_FOR_PURCHASE_DECISION':
      return { playerId, action: { type: 'DECLINE_PURCHASE' } };
    case 'PROPERTY_MANAGEMENT':
      return { playerId, action: { type: 'END_TURN' } };
    default:
      return { playerId, action: { type: 'ROLL' } };
  }
}

/**
 * Encerrar é decisão de gente: um bot concorda assim que todas as pessoas concordaram, mesmo ganhando, e nunca propõe.
 * Vale também para o que está no lugar de quem caiu. A mesa já podia seguir sem essa pessoa, e assim ela ainda é
 * classificada pelo que tem.
 */
function agreeToEnd(state: GameView, { isBot }: BotTable): BotMove | null {
  const { ending } = state;
  if (!ending) return null;
  const missing = activePlayers(state).filter(({ id }) => !ending.votes.includes(id));
  if (missing.length === 0 || !missing.every(({ id }) => isBot(id))) return null;
  return { playerId: missing[0]!.id, action: { type: 'ANSWER_END', proposalId: ending.id, agrees: true } };
}

function wantsToBuy(state: GameView, playerId: PlayerId): boolean {
  const { price } = getTitle(state.pendingPurchase!);
  return getPlayer(state, playerId).cash - price >= MINIMUM_CASH;
}

function settleDebt(state: GameView, playerId: PlayerId): GameAction {
  if (getTurnActions(state, playerId).payDebt.allowed) return { type: 'PAY_DEBT' };
  return raiseFunds(state, playerId) ?? { type: 'DECLARE_BANKRUPTCY' };
}

export function raiseFunds(state: GameView, playerId: PlayerId): GameAction | null {
  const ids = propertiesOf(state, playerId);
  const toMortgage = ids.find((id) => getPropertyActions(state, playerId, id).mortgage.allowed);
  if (toMortgage) return { type: 'MORTGAGE', propertyId: toMortgage };
  const toSell = ids.find((id) => getPropertyActions(state, playerId, id).sellBuilding.allowed);
  if (toSell) return { type: 'SELL_BUILDING', propertyId: toSell };
  const built = ids.find((id) => isBlockedByBuildings(state, id));
  const title = built ? getTitle(built) : null;
  return title?.kind === 'LAND' ? { type: 'LIQUIDATE_GROUP', groupId: title.groupId } : null;
}

function invest(state: GameView, playerId: PlayerId, rng: Rng, table: BotTable): GameAction | null {
  // Na meta, basta esperar a próxima vez: construir vale metade do que custa, e jogaria a vitória fora.
  if (hasReachedGoal(state, playerId)) return null;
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

  return rng.int(3) === 0 ? proposeGroupCompletion(state, playerId, table) : null;
}

/** Tenta comprar a peça que falta em um grupo, pagando acima do preço de tabela. */
function proposeGroupCompletion(
  state: GameView,
  playerId: PlayerId,
  { isStandIn = () => false, mayOffer = () => true }: BotTable,
): GameAction | null {
  if (isStandIn(playerId) || state.trades.some((trade) => trade.fromId === playerId)) return null;
  for (const group of GROUPS) {
    const lands = landsOfGroup(group.id);
    const missing = lands.filter((land) => state.properties[land.id]!.ownerId !== playerId);
    if (missing.length !== 1 || lands.length === missing.length) continue;
    const land = missing[0]!;
    const toId = state.properties[land.id]!.ownerId;
    if (!toId || state.properties[land.id]!.mortgaged || !mayOffer(playerId, land.id)) continue;
    const offer = tradeSide(land.price * 2);
    const request = tradeSide(0, [land.id]);
    if (getPlayer(state, playerId).cash - offer.cash < CASH_CUSHION) continue;
    if (checkTradeTerms(state, { fromId: playerId, toId, offer, request })) continue;
    return { type: 'PROPOSE_TRADE', toId, offer, request, acknowledgeMortgages: true };
  }
  return null;
}

/**
 * Aceita se o que recebe, na mão dele, vale mais que o que entrega. O que entrega conta pela estimativa da mesa, que já
 * pesa o que a peça vale para o outro: ninguém completa um grupo à custa dele por uma ninharia.
 */
function answerTrade(state: GameView, trade: Trade, { isStandIn = () => false }: BotTable): BotMove {
  const { id: tradeId, toId, offer, request } = trade;
  const { cash } = getPlayer(state, toId);
  const net = offer.cash - request.cash;
  const isShort = cash < COMFORTABLE_CASH;
  const margin = net > 0 && isShort ? 100 : net > 0 ? 140 : 115;
  const isWorthIt = sideValue(state, toId, offer, request) * 100 >= tradeEstimate(state, trade).request * margin;
  const keepsCash = net >= 0 || cash + net >= CASH_CUSHION;
  return {
    playerId: toId,
    action:
      isWorthIt && keepsCash && !isStandIn(toId)
        ? { type: 'ACCEPT_TRADE', tradeId, acknowledgeMortgages: true }
        : { type: 'DECLINE_TRADE', tradeId },
  };
}

function bidOrPass(state: GameView, rng: Rng, { isBot }: BotTable): BotMove | null {
  const auction = state.auction!;
  const candidates = contenders(state).filter((id) => isBot(id) && id !== auction.highestBid?.playerId);
  if (candidates.length === 0) return null;
  const playerId = candidates[rng.int(candidates.length)]!;
  const bid = minimumBid(state);
  const limit = Math.min(getTitle(auction.propertyId).price, getPlayer(state, playerId).cash - MINIMUM_CASH);
  return { playerId, action: bid <= limit ? { type: 'BID', amount: bid } : { type: 'PASS_BID' } };
}
