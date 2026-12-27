import type { GameAction, GameView, PlayerId, PropertyId, Trade } from '@rota/shared';
import { getTurnActions } from '../availableActions';
import type { Rng } from '../core/rng';
import { activePlayers, getPlayer, getProperty, hasReachedGoal } from '../core/selectors';
import { getTitle } from '../data/titles';
import { contenders } from '../rules/auction';
import { festivalPlaces } from '../rules/festival';
import { isForSale } from '../rules/forSale';
import { mustPayBail } from '../rules/jail';
import { actingPlayerId } from '../rules/permissions';
import { Dealer, type TradeRemark } from './dealing';
import { completesGroup, decideBid, decidePurchase, invest, raiseFunds, wantsOut } from './spending';
import { TUNING, type Tuning } from './tuning';
import { Appraiser, afterDeal } from './worth';

export { tradeSide } from './dealing';
export type { TradeRemark } from './dealing';
export { OfferMemory } from './memory';
export { styleOfBot, tuningOfBot, type BotStyle } from './styles';

export interface BotMove {
  playerId: PlayerId;
  action: GameAction;
  /** O que ele diz junto, ao recusar a proposta de uma pessoa: sem pista nenhuma, ela só pode adivinhar o preço. */
  remark?: TradeRemark;
}

export interface BotTable {
  /** Por quem o bot decide. Os outros são gente, e ele espera por eles. */
  isBot: (playerId: PlayerId) => boolean;
  /** Se ele está no lugar de uma pessoa que pode voltar. Aí não negocia: uma troca não tem volta. */
  isStandIn?: (playerId: PlayerId) => boolean;
  /** Se ele pode pôr este título em uma proposta agora (`OfferMemory`). Sem isto ele não propõe: repetiria um pedido recusado. */
  mayOffer?: (fromId: PlayerId, propertyId: PropertyId) => boolean;
  /** Se esta pessoa ouviu uma proposta há pouco e merece sossego (`OfferMemory`). Quem pôs uma placa ouve por ela mesmo assim. */
  isAtPeace?: (playerId: PlayerId) => boolean;
  /** Se ele joga no nível tranquilo: deixa passar metade das compras, e assim sobram títulos para as pessoas. */
  isCalm?: (playerId: PlayerId) => boolean;
  /** O jeito de jogar de cada bot (`styles.ts`). Sem isto, todos jogam equilibrado. */
  tuningOf?: (playerId: PlayerId) => Tuning;
  /** A hora do servidor, para saber quanto falta em uma partida com relógio. Sem ela, joga como se não houvesse um. */
  now?: number;
}

/**
 * O que um bot faz agora, ou null se a mesa espera por gente. Joga para ganhar: compara as mesas a que cada escolha
 * leva e fica com a que aumenta a parte dele (`worth.ts`). Negocia, constrói, disputa leilões e levanta dinheiro.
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
  // Uma proposta vale por uma volta. Depois disso a mesa é outra, e a tela de quem não respondeu fica limpa.
  const stale = state.hasRolled ? undefined : state.trades.find(({ fromId }) => fromId === playerId);
  if (stale) return act({ type: 'CANCEL_TRADE', tradeId: stale.id });

  if (state.openFestival) {
    const place = festivalPlace(state, playerId, table);
    if (place) return act({ type: 'START_FESTIVAL', propertyId: place });
  }
  switch (state.phase) {
    case 'DEBT_RESOLUTION':
      return act(settleDebt(state, playerId, table));
    case 'WAITING_FOR_PURCHASE_DECISION':
      return act(buyOrPass(state, playerId, rng, table));
    case 'JAIL_DECISION':
      return act(leaveJail(state, playerId, table));
    case 'WAITING_FOR_ROLL':
      return act({ type: 'ROLL' });
    default:
      // Na meta, basta começar a próxima vez com ela: qualquer gasto jogaria a vitória fora.
      if (hasReachedGoal(state, playerId)) return act({ type: 'END_TURN' });
      return act(invest(appraise(state, playerId, table), playerId) ?? proposeTrade(state, playerId, table) ?? { type: 'END_TURN' });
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
      return { playerId, action: settleDebt(state, playerId, table) };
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

const appraise = (state: GameView, playerId: PlayerId, { now, tuningOf = () => TUNING }: Pick<BotTable, 'now' | 'tuningOf'>): Appraiser =>
  new Appraiser(state, now ?? null, tuningOf(playerId));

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

/** Um passo para sair de uma dívida, para quem precisa de qualquer um. */
export function payOrRaise(state: GameView, playerId: PlayerId, table: Pick<BotTable, 'now' | 'tuningOf'> = {}): GameAction {
  if (getTurnActions(state, playerId).payDebt.allowed) return { type: 'PAY_DEBT' };
  const missing = state.debts[0]!.amount - getPlayer(state, playerId).cash;
  return raiseFunds(appraise(state, playerId, table), playerId, missing) ?? { type: 'DECLARE_BANKRUPTCY' };
}

function settleDebt(state: GameView, playerId: PlayerId, table: BotTable): GameAction {
  // Quem já não tem como pagar sai logo: vender uma por uma só faria a mesa assistir.
  if (getTurnActions(state, playerId).declareBankruptcy.allowed) return { type: 'DECLARE_BANKRUPTCY' };
  return payOrRaise(state, playerId, table);
}

function leaveJail(state: GameView, playerId: PlayerId, table: BotTable): GameAction {
  const { useJailPass, payBail } = getTurnActions(state, playerId);
  const isOut = mustPayBail(state, playerId) || wantsOut(appraise(state, playerId, table), playerId);
  if (isOut && useJailPass.allowed) return { type: 'USE_JAIL_PASS' };
  if (mustPayBail(state, playerId) || (isOut && payBail.allowed)) return { type: 'PAY_BAIL' };
  return { type: 'ROLL' };
}

/** Levar a festa não custa nada, e ainda a tira de outra pessoa. Só fica onde está se já é no melhor título de quem joga. */
function festivalPlace(state: GameView, playerId: PlayerId, table: BotTable): PropertyId | null {
  const appraiser = appraise(state, playerId, table);
  const gain = (id: PropertyId): number => appraiser.festivalGain(playerId, id);
  const { festival } = state;
  const isMine = festival !== null && getProperty(state, festival).ownerId === playerId;
  const [best] = festivalPlaces(state, playerId).sort((a, b) => gain(b) - gain(a));
  return best && (!isMine || gain(best) > gain(festival)) ? best : null;
}

/**
 * Se foi este bot que, podendo comprar, mandou o título a leilão. O tranquilo não volta para arrematá-lo mais barato: sairia
 * ganhando com a própria calma. Quem recusou por falta de dinheiro dá lances como todos.
 */
function hasLetGo(state: GameView, playerId: PlayerId): boolean {
  const { propertyId } = state.auction!;
  return playerId === state.currentPlayerId && getPlayer(state, playerId).cash >= getTitle(propertyId).price && !completesGroup(state, propertyId, playerId);
}

function buyOrPass(state: GameView, playerId: PlayerId, rng: Rng, table: BotTable): GameAction {
  const isCalm = table.isCalm?.(playerId) ?? false;
  const decision = decidePurchase(appraise(state, playerId, table), playerId, isCalm);
  // A peça que fecha um grupo ninguém deixa passar: seria descuido, e não calma, e a mesa ficaria sem casas.
  const isOrdinary = decision.type === 'BUY' && !completesGroup(state, state.pendingPurchase!, playerId);
  return isCalm && isOrdinary && rng.int(2) === 0 ? { type: 'DECLINE_PURCHASE' } : decision;
}

function proposeTrade(state: GameView, playerId: PlayerId, table: BotTable): GameAction | null {
  const { isStandIn = () => false, mayOffer = () => false, isAtPeace = () => false } = table;
  if (isStandIn(playerId) || state.trades.some(({ fromId }) => fromId === playerId)) return null;
  return new Dealer(appraise(state, playerId, table)).propose(
    playerId,
    (toId, takes) => takes.every((id) => mayOffer(playerId, id) && (!isAtPeace(toId) || isForSale(state, id))),
  );
}

/** Aceita, recusa ou, com gente, responde com o preço que serviria. A contraproposta vai antes da recusa, como na tela. */
function answerTrade(state: GameView, trade: Trade, table: BotTable): BotMove {
  const { id: tradeId, fromId, toId } = trade;
  const act = (action: GameAction): BotMove => ({ playerId: toId, action });
  const decline = act({ type: 'DECLINE_TRADE', tradeId });
  if (table.isStandIn?.(toId)) return decline;
  const isWinning = hasReachedGoal(state, toId);
  if (isWinning && !hasReachedGoal(afterDeal(state, trade), toId)) return decline;
  const dealer = new Dealer(appraise(state, toId, table));
  if (dealer.accepts(trade)) return act({ type: 'ACCEPT_TRADE', tradeId, acknowledgeMortgages: true });
  // Uma resposta por assunto: sem isto, duas pessoas teimosas trocariam contrapropostas para sempre.
  const isNews = [...trade.offer.propertyIds, ...trade.request.propertyIds].every((id) => table.mayOffer?.(toId, id) ?? false);
  const hasAnswered = state.trades.some((item) => item.fromId === toId && item.toId === fromId);
  const counter = isWinning || !isNews || hasAnswered || table.isBot(fromId) ? null : dealer.counter(trade);
  if (counter) return act(counter);
  // Com a contraproposta na mesa, o preço dele já está dito.
  return hasAnswered || isWinning || table.isBot(fromId) ? decline : { ...decline, remark: dealer.remarkOn(trade) };
}

function bidOrPass(state: GameView, rng: Rng, table: BotTable): BotMove | null {
  const candidates = contenders(state).filter((id) => table.isBot(id) && id !== state.auction!.highestBid?.playerId);
  if (candidates.length === 0) return null;
  const playerId = candidates[rng.int(candidates.length)]!;
  return { playerId, action: table.isCalm?.(playerId) && hasLetGo(state, playerId) ? { type: 'PASS_BID' } : decideBid(appraise(state, playerId, table), playerId) };
}
