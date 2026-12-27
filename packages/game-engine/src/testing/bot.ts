import type { GameAction, GameState, PlayerId, PropertyId } from '@rota/shared';
import { getPropertyActions, getTurnActions } from '../availableActions';
import { OfferMemory, nextBotMove, payOrRaise, tradeSide as side, type BotMove } from '../bot';
import type { Rng } from '../core/rng';
import { activeOpponents, activePlayers, getPlayer, isActive, propertiesOf } from '../core/selectors';
import { getTitle } from '../data/titles';
import { contenders, minimumBid } from '../rules/auction';
import { festivalPlaces } from '../rules/festival';
import { actingPlayerId } from '../rules/permissions';
import { checkTradeTerms } from '../rules/trade';

export type { BotMove };

/** Uma memória por partida simulada: cada uma tem o próprio sorteio. */
const memories = new WeakMap<Rng, OfferMemory>();

/** O mesmo bot do jogo, no lugar de todos. É ele que joga na simulação econômica. */
export function chooseBotMove(state: GameState, rng: Rng, now?: number): BotMove {
  const memory = memories.get(rng) ?? new OfferMemory();
  memories.set(rng, memory);
  const mayOffer = (fromId: PlayerId, propertyId: PropertyId): boolean => memory.mayOffer(state.turn, fromId, propertyId);
  const move = nextBotMove(state, rng, { isBot: () => true, mayOffer, now });
  if (!move) throw new Error(`Sem decisão possível na fase ${state.phase}`);
  memory.note(state.turn, move);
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
  const vote = voteOrPropose(state, rng);
  if (vote) return vote;
  if (state.phase === 'AUCTION') return bidOrPass(state, rng);

  // Quem parou na Praça Livre costuma dar a festa, mas às vezes a deixa passar.
  if (state.openFestival && rng.int(4) > 0) {
    const places = festivalPlaces(state, state.currentPlayerId);
    if (places.length > 0) return { playerId: state.currentPlayerId, action: { type: 'START_FESTIVAL', propertyId: pick(places) } };
  }

  const proposal = rng.int(6) === 0 ? (randomTrade(state, rng) ?? randomSign(state, rng)) : null;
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
  if (turn.raiseAndPay.allowed) options.push({ type: 'RAISE_AND_PAY' });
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
  if (options.length === 0) options.push(payOrRaise(state, playerId));
  return { playerId, action: pick(options) };
}

/** Raro de propósito: uma mesa que encerrasse cedo deixaria de exercitar o resto. */
function voteOrPropose(state: GameState, rng: Rng): BotMove | null {
  const { ending } = state;
  if (!ending) {
    if (rng.int(700) > 0) return null;
    const { id } = activePlayers(state)[rng.int(activePlayers(state).length)]!;
    return getTurnActions(state, id).proposeEnd.allowed ? { playerId: id, action: { type: 'PROPOSE_END' } } : null;
  }
  if (rng.int(4) > 0) return null;
  const waiting = activePlayers(state).filter(({ id }) => !ending.votes.includes(id));
  return { playerId: waiting[rng.int(waiting.length)]!.id, action: { type: 'ANSWER_END', proposalId: ending.id, agrees: rng.int(3) === 0 } };
}

/** Põe ou tira a placa de um título de alguém. */
function randomSign(state: GameState, rng: Rng): BotMove | null {
  const owned = Object.entries(state.properties).flatMap(([propertyId, { ownerId }]) => (ownerId ? [{ propertyId, playerId: ownerId }] : []));
  if (owned.length === 0) return null;
  const { propertyId, playerId } = owned[rng.int(owned.length)]!;
  const { putUpForSale, takeOffSale } = getPropertyActions(state, playerId, propertyId);
  return putUpForSale.allowed || takeOffSale.allowed ? { playerId, action: { type: 'SET_FOR_SALE', propertyId, isOn: putUpForSale.allowed } } : null;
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
