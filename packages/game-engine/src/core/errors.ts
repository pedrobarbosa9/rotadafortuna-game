export type RuleCode =
  | 'GAME_OVER'
  | 'NOT_PLAYER'
  | 'ELIMINATED'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'INSUFFICIENT_FUNDS'
  | 'UNKNOWN_PROPERTY'
  | 'NOT_OWNER'
  | 'NOT_BUILDABLE'
  | 'INCOMPLETE_GROUP'
  | 'MORTGAGED'
  | 'NOT_MORTGAGED'
  | 'UNEVEN'
  | 'MAX_LEVEL'
  | 'NO_STOCK'
  | 'HAS_BUILDINGS'
  | 'NO_BUILDINGS'
  | 'NO_CARD'
  | 'BAIL_REQUIRED'
  | 'ALREADY_FESTIVE'
  | 'INVALID_BID'
  | 'INVALID_TRADE'
  | 'NEEDS_ACKNOWLEDGEMENT'
  | 'CAN_STILL_PAY'
  | 'CANNOT_PAY'
  | 'INVALID_PROPOSAL'
  | 'INVALID_SETUP';

/** Violação de regra. A mensagem já vem pronta para o jogador ler. */
export class RuleError extends Error {
  readonly code: RuleCode;

  constructor(code: RuleCode, message: string) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}

/** Resultado de uma verificação de regra: null quando permitido. */
export type Violation = RuleError | null;

export function assertAllowed(violation: Violation): void {
  if (violation) throw violation;
}
