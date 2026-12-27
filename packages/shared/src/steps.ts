import type { GameActionType } from './actions';

/**
 * Ações que fazem o turno andar. Elas só valem para o passo em que o jogador as viu:
 * um segundo clique em "Lançar dados" depois de uma dupla chega com o passo antigo e é recusado.
 */
export const STEP_BOUND_ACTIONS: ReadonlySet<GameActionType> = new Set<GameActionType>([
  'ROLL',
  'PAY_BAIL',
  'USE_JAIL_PASS',
  'BUY',
  'DECLINE_PURCHASE',
  'END_TURN',
  'BUILD',
  'SELL_BUILDING',
  'LIQUIDATE_GROUP',
  'MORTGAGE',
  'REDEEM',
  'PAY_DEBT',
  'RAISE_AND_PAY',
  'DECLARE_BANKRUPTCY',
]);

/**
 * Ações conferidas contra o passo que o jogador via. Além das que fazem o turno andar, os lances:
 * eles não mudam o passo (várias pessoas disputam ao mesmo tempo), mas um lance reenviado após uma
 * queda não pode cair no leilão seguinte, de outro título. A escolha da festa também: reenviada, valeria na próxima parada na praça.
 */
export const STEP_CHECKED_ACTIONS: ReadonlySet<GameActionType> = new Set<GameActionType>([
  ...STEP_BOUND_ACTIONS,
  'BID',
  'PASS_BID',
  'START_FESTIVAL',
]);
