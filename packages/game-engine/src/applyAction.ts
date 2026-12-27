import { STEP_BOUND_ACTIONS, type GameAction, type GameState, type PlayerId, type Timer } from '@rota/shared';
import { Draft, type EngineContext, type EngineResult } from './core/draft';
import { RuleError } from './core/errors';
import { getPlayer } from './core/selectors';
import { deadlineOf, pauseTimer, resumeTimer } from './core/timer';
import { closeAuction, passBid, placeBid } from './rules/auction';
import { build, liquidateGroup, sellBuilding } from './rules/building';
import { payBail, payDebt } from './rules/debt';
import { abandon, declareBankruptcy } from './rules/elimination';
import { answerEnd, proposeEnd } from './rules/ending';
import { finishByCount } from './rules/endgame';
import { spendJailPass } from './rules/jail';
import { pruneFestival, startFestival } from './rules/festival';
import { pruneSigns, setForSale } from './rules/forSale';
import { raiseAndPay } from './rules/liquidation';
import { mortgage, redeem } from './rules/mortgage';
import { acceptTrade, cancelTrade, declineTrade, proposeTrade, pruneTrades } from './rules/trade';
import { concludeTurn, syncTurnTimer } from './rules/timeout';
import { buy, declinePurchase, endTurn, roll, settle } from './rules/turn';

function dispatch(draft: Draft, playerId: PlayerId, action: GameAction): void {
  switch (action.type) {
    case 'ROLL':
      return roll(draft, playerId);
    case 'PAY_BAIL':
      return payBail(draft, playerId);
    case 'USE_JAIL_PASS':
      return spendJailPass(draft, playerId);
    case 'BUY':
      return buy(draft, playerId);
    case 'DECLINE_PURCHASE':
      return declinePurchase(draft, playerId);
    case 'END_TURN':
      return endTurn(draft, playerId);
    case 'BID':
      return placeBid(draft, playerId, action.amount);
    case 'PASS_BID':
      return passBid(draft, playerId);
    case 'BUILD':
      return build(draft, playerId, action.propertyId);
    case 'SELL_BUILDING':
      return sellBuilding(draft, playerId, action.propertyId);
    case 'LIQUIDATE_GROUP':
      return liquidateGroup(draft, playerId, action.groupId);
    case 'MORTGAGE':
      return mortgage(draft, playerId, action.propertyId);
    case 'REDEEM':
      return redeem(draft, playerId, action.propertyId);
    case 'PAY_DEBT':
      return payDebt(draft, playerId);
    case 'RAISE_AND_PAY':
      return raiseAndPay(draft, playerId);
    case 'DECLARE_BANKRUPTCY':
      return declareBankruptcy(draft, playerId);
    case 'PROPOSE_TRADE':
      return proposeTrade(draft, playerId, action);
    case 'ACCEPT_TRADE':
      return acceptTrade(draft, playerId, action.tradeId, action.acknowledgeMortgages);
    case 'DECLINE_TRADE':
      return declineTrade(draft, playerId, action.tradeId);
    case 'CANCEL_TRADE':
      return cancelTrade(draft, playerId, action.tradeId);
    case 'START_FESTIVAL':
      return startFestival(draft, playerId, action.propertyId);
    case 'SET_FOR_SALE':
      return setForSale(draft, playerId, action.propertyId, action.isOn);
    case 'PROPOSE_END':
      return proposeEnd(draft, playerId);
    case 'ANSWER_END':
      return answerEnd(draft, playerId, action.proposalId, action.agrees);
  }
}

/**
 * Aplica a intenção de um jogador. Função pura: devolve um novo estado e os eventos gerados,
 * ou lança RuleError sem alterar nada.
 */
export function applyAction(
  state: GameState,
  playerId: PlayerId,
  action: GameAction,
  context: EngineContext,
): EngineResult {
  if (state.phase === 'GAME_OVER') throw new RuleError('GAME_OVER', 'A partida terminou.');
  if (getPlayer(state, playerId).status !== 'ACTIVE') {
    throw new RuleError('ELIMINATED', 'Você não está mais na partida.');
  }
  const draft = new Draft(state, context);
  dispatch(draft, playerId, action);
  settle(draft);
  pruneTrades(draft);
  pruneSigns(draft, state);
  pruneFestival(draft);
  syncTurnTimer(draft, state, action.type);
  if (STEP_BOUND_ACTIONS.has(action.type)) draft.state.step += 1;
  return draft.finish();
}

/** Ações que só o servidor pode originar. Nunca chegam pela rede. */
export type SystemAction =
  | { type: 'ABANDON'; playerId: PlayerId }
  | { type: 'AUCTION_TIMEOUT' }
  | { type: 'TURN_TIMEOUT' }
  | { type: 'TIME_UP' }
  /** O prazo da decisão acompanha o relógio da partida: os dois esperam quem precisa agir voltar. */
  | { type: 'SET_TIMERS'; clockRunning: boolean; auctionRunning: boolean }
  /** Só deixa registrado no histórico quem está jogando por quem. */
  | { type: 'BOT_CONTROL'; playerId: PlayerId; isOn: boolean };

function dispatchSystem(draft: Draft, action: SystemAction): void {
  const { state } = draft;
  switch (action.type) {
    case 'ABANDON':
      if (getPlayer(state, action.playerId).status === 'ACTIVE') abandon(draft, action.playerId);
      return;
    case 'AUCTION_TIMEOUT': {
      const deadline = state.auction && deadlineOf(state.auction.timer);
      if (deadline !== null && draft.now >= deadline) closeAuction(draft);
      return;
    }
    case 'TURN_TIMEOUT': {
      const deadline = state.turnTimer && deadlineOf(state.turnTimer);
      if (deadline !== null && draft.now >= deadline) concludeTurn(draft);
      return;
    }
    case 'TIME_UP': {
      const deadline = state.clock && deadlineOf(state.clock);
      if (deadline !== null && draft.now >= deadline) finishByCount(draft, 'TIME_UP');
      return;
    }
    case 'BOT_CONTROL':
      draft.emit({ type: 'BOT_CONTROL', playerId: action.playerId, isOn: action.isOn });
      return;
    case 'SET_TIMERS': {
      const set = (timer: Timer, running: boolean): Timer => (running ? resumeTimer : pauseTimer)(timer, draft.now);
      if (state.clock) state.clock = set(state.clock, action.clockRunning);
      if (state.turnTimer) state.turnTimer = set(state.turnTimer, action.clockRunning);
      if (state.auction) state.auction.timer = set(state.auction.timer, action.auctionRunning);
      return;
    }
  }
}

export function applySystemAction(state: GameState, action: SystemAction, context: EngineContext): EngineResult {
  if (state.phase === 'GAME_OVER') return { state, events: [] };
  const draft = new Draft(state, context);
  dispatchSystem(draft, action);
  settle(draft);
  pruneTrades(draft);
  pruneSigns(draft, state);
  pruneFestival(draft);
  syncTurnTimer(draft, state);
  // Saber quem está no comando não muda a mesa: um clique feito naquela hora continua valendo.
  if (draft.events.length > 0 && action.type !== 'BOT_CONTROL') draft.state.step += 1;
  return draft.finish();
}
