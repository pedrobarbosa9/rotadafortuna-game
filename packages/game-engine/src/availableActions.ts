import type { GameView, GroupId, PlayerId, PropertyId } from '@rota/shared';
import type { Violation } from './core/errors';
import { isActive, propertiesOf } from './core/selectors';
import { getTitle } from './data/titles';
import { checkBid, checkPassBid, minimumBid } from './rules/auction';
import { checkBuild, checkLiquidateGroup, checkSellBuilding } from './rules/building';
import { checkBankruptcy, checkPayDebt } from './rules/debt';
import { checkPayBail, checkSpendJailPass } from './rules/jail';
import { checkAnswerEnd, checkProposeEnd } from './rules/ending';
import { checkStartFestival } from './rules/festival';
import { checkSetForSale } from './rules/forSale';
import { checkRaiseAndPay } from './rules/liquidation';
import { checkMortgage, checkRedeem } from './rules/mortgage';
import { checkCanTrade, checkPropose } from './rules/trade';
import { checkBuy, checkDeclinePurchase, checkEndTurn, checkRoll } from './rules/turn';

export interface Availability {
  allowed: boolean;
  /** Por que não pode, em texto para o jogador. */
  reason: string | null;
}

const toAvailability = (violation: Violation): Availability => ({
  allowed: violation === null,
  reason: violation?.message ?? null,
});

export interface TurnActions {
  roll: Availability;
  payBail: Availability;
  useJailPass: Availability;
  buy: Availability;
  declinePurchase: Availability;
  endTurn: Availability;
  bid: Availability;
  passBid: Availability;
  payDebt: Availability;
  /** Vender e hipotecar o que falta, na ordem das regras, e pagar de uma vez. */
  raiseAndPay: Availability;
  declareBankruptcy: Availability;
  /** Responder a uma proposta aberta ou cancelar a própria. */
  trade: Availability;
  /** Começar uma proposta nova. */
  propose: Availability;
  /** Propor à mesa encerrar agora e contar a fortuna. */
  proposeEnd: Availability;
  /** Concordar com a proposta aberta de encerrar. Recusar pode quem quiser, enquanto ela estiver aberta. */
  agreeToEnd: Availability;
}

/**
 * As mesmas verificações que o servidor usa ao executar. A interface consulta isto para
 * habilitar botões, então tela e regra nunca divergem. A palavra final continua no servidor.
 */
export function getTurnActions(state: GameView, playerId: PlayerId): TurnActions {
  const check = (violation: () => Violation): Availability =>
    isActive(state, playerId) && state.phase !== 'GAME_OVER'
      ? toAvailability(violation())
      : { allowed: false, reason: 'Você não está mais jogando esta partida.' };
  return {
    roll: check(() => checkRoll(state, playerId)),
    payBail: check(() => checkPayBail(state, playerId)),
    useJailPass: check(() => checkSpendJailPass(state, playerId)),
    buy: check(() => checkBuy(state, playerId)),
    declinePurchase: check(() => checkDeclinePurchase(state, playerId)),
    endTurn: check(() => checkEndTurn(state, playerId)),
    bid: check(() => checkBid(state, playerId, minimumBid(state))),
    passBid: check(() => checkPassBid(state, playerId)),
    payDebt: check(() => checkPayDebt(state, playerId)),
    raiseAndPay: check(() => checkRaiseAndPay(state, playerId)),
    declareBankruptcy: check(() => checkBankruptcy(state, playerId)),
    trade: check(() => checkCanTrade(state, playerId)),
    propose: check(() => checkPropose(state, playerId)),
    proposeEnd: check(() => checkProposeEnd(state)),
    agreeToEnd: check(() => checkAnswerEnd(state, playerId, state.ending?.id ?? '', true)),
  };
}

export interface PropertyActions {
  build: Availability;
  sellBuilding: Availability;
  mortgage: Availability;
  redeem: Availability;
  /** Pôr ou tirar a placa "Vende-se". */
  putUpForSale: Availability;
  takeOffSale: Availability;
  /** Dar ali a festa de quem parou na Praça Livre. */
  startFestival: Availability;
}

export function getPropertyActions(state: GameView, playerId: PlayerId, propertyId: PropertyId): PropertyActions {
  return {
    build: toAvailability(checkBuild(state, playerId, propertyId)),
    sellBuilding: toAvailability(checkSellBuilding(state, playerId, propertyId)),
    mortgage: toAvailability(checkMortgage(state, playerId, propertyId)),
    redeem: toAvailability(checkRedeem(state, playerId, propertyId)),
    putUpForSale: toAvailability(checkSetForSale(state, playerId, propertyId, true)),
    takeOffSale: toAvailability(checkSetForSale(state, playerId, propertyId, false)),
    startFestival: toAvailability(checkStartFestival(state, playerId, propertyId)),
  };
}

export function canLiquidateGroup(state: GameView, playerId: PlayerId, groupId: GroupId): Availability {
  return toAvailability(checkLiquidateGroup(state, playerId, groupId));
}

/** Há algo a construir, vender, hipotecar ou resgatar agora? */
export function hasManagementOptions(state: GameView, playerId: PlayerId): boolean {
  return propertiesOf(state, playerId).some((id) => {
    const actions = getPropertyActions(state, playerId, id);
    const canBuild = getTitle(id).kind === 'LAND' && actions.build.allowed;
    return canBuild || actions.sellBuilding.allowed || actions.mortgage.allowed || actions.redeem.allowed;
  });
}
