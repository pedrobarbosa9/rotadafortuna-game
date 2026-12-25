import type { GameAction, GameView, GroupId, Money, PlayerId, PropertyId, Trade, TradeId, TradeSide } from '@rota/shared';
import type { Draft } from '../core/draft';
import { RuleError, assertAllowed, type Violation } from '../core/errors';
import { buildsAsGroup, getPlayer, getProperty, isActive, isBlockedByBuildings, ownsGroup, transferFee } from '../core/selectors';
import { GROUPS, findTitle, landsOfGroup } from '../data/titles';

const MAX_OPEN_TRADES_PER_PLAYER = 3;

export type ProposeTradeAction = Extract<GameAction, { type: 'PROPOSE_TRADE' }>;
type TradeTerms = Pick<Trade, 'fromId' | 'toId' | 'offer' | 'request'>;

const invalid = (message: string): RuleError => new RuleError('INVALID_TRADE', message);

/** Títulos hipotecados entre os envolvidos, em ordem estável para comparação. */
function mortgagedAmong(state: GameView, ids: PropertyId[]): PropertyId[] {
  return ids.filter((id) => getProperty(state, id).mortgaged).sort();
}

/** Taxa de cartório devida por quem recebe os títulos hipotecados de um lado da troca. */
export function tradeFees(state: GameView, received: TradeSide): Money {
  return mortgagedAmong(state, received.propertyIds).reduce((sum, id) => sum + transferFee(state, id), 0);
}

/**
 * Grupos que a troca completa, e para quem. Só avisa: as regras não proíbem. Com hipoteca no grupo, o aluguel só
 * dobra depois do resgate, mas o que muda a mesa é ele ter ficado inteiro com uma pessoa.
 */
export function groupsCompletedByTrade(state: GameView, terms: TradeTerms): { playerId: PlayerId; groupId: GroupId }[] {
  const { fromId, toId, offer, request } = terms;
  const ownerAfter = (id: PropertyId): PlayerId | null => {
    if (offer.propertyIds.includes(id)) return toId;
    return request.propertyIds.includes(id) ? fromId : getProperty(state, id).ownerId;
  };
  return [fromId, toId].flatMap((playerId) =>
    GROUPS.filter(
      ({ id }) => !ownsGroup(state, playerId, id) && landsOfGroup(id).every((land) => ownerAfter(land.id) === playerId),
    ).map(({ id }) => ({ playerId, groupId: id })),
  );
}

function checkSide(state: GameView, ownerId: PlayerId, side: TradeSide): Violation {
  const owner = getPlayer(state, ownerId);
  if (new Set(side.propertyIds).size !== side.propertyIds.length) {
    return invalid('Há títulos repetidos na proposta.');
  }
  if (new Set(side.cardIds).size !== side.cardIds.length) {
    return invalid('Há cartas repetidas na proposta.');
  }
  for (const id of side.propertyIds) {
    const title = findTitle(id);
    if (!title) return invalid('A proposta inclui um título que não existe.');
    if (getProperty(state, id).ownerId !== ownerId) return invalid(`${title.name} não pertence a ${owner.name}.`);
    if (isBlockedByBuildings(state, id)) {
      return invalid(`Venda as construções ${buildsAsGroup(state) ? 'do grupo de' : 'de'} ${title.name} antes de negociar.`);
    }
  }
  if (!side.cardIds.every((id) => owner.heldCards.includes(id))) {
    return invalid(`${owner.name} não tem mais a carta incluída na proposta.`);
  }
  if (side.cash > owner.cash) return invalid(`${owner.name} não tem saldo para essa proposta.`);
  return null;
}

const hasAsset = (side: TradeSide): boolean => side.propertyIds.length + side.cardIds.length > 0;
const isEmpty = (side: TradeSide): boolean => side.cash === 0 && !hasAsset(side);

export function checkTradeTerms(state: GameView, terms: TradeTerms): Violation {
  const { fromId, toId, offer, request } = terms;
  if (fromId === toId) return invalid('Escolha outro jogador para negociar.');
  if (!isActive(state, fromId) || !isActive(state, toId)) {
    return invalid('Esse jogador não está mais na partida.');
  }
  // Sem contrapartida seria doação ou empréstimo, que as regras não permitem.
  if (isEmpty(offer) || isEmpty(request)) return invalid('Os dois lados precisam oferecer alguma coisa.');
  if (!hasAsset(offer) && !hasAsset(request)) {
    return invalid('Inclua ao menos um título ou carta na negociação.');
  }

  const denied = checkSide(state, fromId, offer) ?? checkSide(state, toId, request);
  if (denied) return denied;

  const from = getPlayer(state, fromId);
  const to = getPlayer(state, toId);
  if (from.cash - offer.cash + request.cash < tradeFees(state, request)) {
    return invalid(`${from.name} não tem saldo para a taxa dos títulos hipotecados.`);
  }
  if (to.cash - request.cash + offer.cash < tradeFees(state, offer)) {
    return invalid(`${to.name} não tem saldo para a taxa dos títulos hipotecados.`);
  }
  return null;
}

export function checkCanTrade(state: GameView, playerId: PlayerId): Violation {
  if (state.phase === 'GAME_OVER') return new RuleError('GAME_OVER', 'A partida terminou.');
  if (!isActive(state, playerId)) return new RuleError('ELIMINATED', 'Você não está mais na partida.');
  return state.phase === 'AUCTION'
    ? new RuleError('WRONG_PHASE', 'Espere o leilão terminar para negociar.')
    : null;
}

/** Para começar outra proposta. Responder às que já estão abertas não depende disto. */
export function checkPropose(state: GameView, playerId: PlayerId): Violation {
  const denied = checkCanTrade(state, playerId);
  if (denied) return denied;
  return state.trades.filter((trade) => trade.fromId === playerId).length >= MAX_OPEN_TRADES_PER_PLAYER
    ? invalid(`Você já tem ${MAX_OPEN_TRADES_PER_PLAYER} propostas abertas. Cancele uma para enviar outra.`)
    : null;
}

function assertAcknowledged(state: GameView, received: TradeSide, acknowledged: boolean): void {
  if (mortgagedAmong(state, received.propertyIds).length > 0 && !acknowledged) {
    throw new RuleError(
      'NEEDS_ACKNOWLEDGEMENT',
      'Há título hipotecado na troca. Confirme que você aceita a taxa e as condições de resgate.',
    );
  }
}

export function proposeTrade(draft: Draft, fromId: PlayerId, action: ProposeTradeAction): void {
  const { state } = draft;
  const { toId, offer, request } = action;
  assertAllowed(checkPropose(state, fromId));
  assertAllowed(checkTradeTerms(state, { fromId, toId, offer, request }));
  assertAcknowledged(state, request, action.acknowledgeMortgages);
  const trade: Trade = {
    id: draft.nextId('t'),
    fromId,
    toId,
    offer,
    request,
    mortgagedIds: mortgagedAmong(state, [...offer.propertyIds, ...request.propertyIds]),
  };
  state.trades.push(trade);
  draft.emit({ type: 'TRADE_PROPOSED', trade });
}

function findTrade(state: GameView, tradeId: TradeId): Trade {
  const trade = state.trades.find((item) => item.id === tradeId);
  if (!trade) throw invalid('Essa proposta não está mais aberta.');
  return trade;
}

function closeTrade(draft: Draft, trade: Trade, outcome: 'DECLINED' | 'CANCELED' | 'INVALIDATED'): void {
  draft.state.trades = draft.state.trades.filter((item) => item.id !== trade.id);
  draft.emit({ type: 'TRADE_CLOSED', trade, outcome });
}

export function declineTrade(draft: Draft, playerId: PlayerId, tradeId: TradeId): void {
  const trade = findTrade(draft.state, tradeId);
  if (trade.toId !== playerId) throw invalid('Só quem recebeu a proposta pode recusá-la.');
  closeTrade(draft, trade, 'DECLINED');
}

export function cancelTrade(draft: Draft, playerId: PlayerId, tradeId: TradeId): void {
  const trade = findTrade(draft.state, tradeId);
  if (trade.fromId !== playerId) throw invalid('Só quem enviou a proposta pode cancelá-la.');
  closeTrade(draft, trade, 'CANCELED');
}

/** A proposta só vale enquanto bens, saldos e hipotecas forem os mesmos que os dois lados viram. */
function checkStillValid(state: GameView, trade: Trade): Violation {
  const denied = checkTradeTerms(state, trade);
  if (denied) return denied;
  const mortgagedNow = mortgagedAmong(state, [...trade.offer.propertyIds, ...trade.request.propertyIds]);
  return mortgagedNow.join() === trade.mortgagedIds.join()
    ? null
    : invalid('A situação de hipoteca dos títulos mudou desde a proposta.');
}

function moveAssets(draft: Draft, fromId: PlayerId, toId: PlayerId, side: TradeSide): void {
  const { state } = draft;
  for (const id of side.propertyIds) getProperty(state, id).ownerId = toId;
  const from = getPlayer(state, fromId);
  from.heldCards = from.heldCards.filter((id) => !side.cardIds.includes(id));
  getPlayer(state, toId).heldCards.push(...side.cardIds);
}

export function acceptTrade(draft: Draft, playerId: PlayerId, tradeId: TradeId, acknowledged: boolean): void {
  const { state } = draft;
  assertAllowed(checkCanTrade(state, playerId));
  const trade = findTrade(state, tradeId);
  if (trade.toId !== playerId) throw invalid('Só quem recebeu a proposta pode aceitá-la.');
  assertAllowed(checkStillValid(state, trade));
  assertAcknowledged(state, trade.offer, acknowledged);

  const { fromId, toId, offer, request } = trade;
  const fromFees = tradeFees(state, request);
  const toFees = tradeFees(state, offer);

  state.trades = state.trades.filter((item) => item.id !== trade.id);
  draft.emit({ type: 'TRADE_ACCEPTED', trade });
  // Só a diferença em dinheiro circula, para uma troca válida nunca falhar pela ordem dos pagamentos.
  const net = offer.cash - request.cash;
  if (net > 0) draft.transfer(fromId, toId, net, 'TRADE');
  if (net < 0) draft.transfer(toId, fromId, -net, 'TRADE');
  moveAssets(draft, fromId, toId, offer);
  moveAssets(draft, toId, fromId, request);
  draft.transfer(fromId, 'BANK', fromFees, 'TRANSFER_FEE');
  draft.transfer(toId, 'BANK', toFees, 'TRANSFER_FEE');
  getPlayer(state, fromId).stats.trades += 1;
  getPlayer(state, toId).stats.trades += 1;
}

/** Fecha as propostas que outra jogada tornou impossíveis. */
export function pruneTrades(draft: Draft): void {
  for (const trade of [...draft.state.trades]) {
    if (checkStillValid(draft.state, trade)) closeTrade(draft, trade, 'INVALIDATED');
  }
}
