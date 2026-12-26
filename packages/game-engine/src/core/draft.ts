import type { GameEvent, GameEventBody, GameState, Money, MoneyReason, Party, PropertyId } from '@rota/shared';
import { RuleError } from './errors';
import type { Rng } from './rng';
import { getPlayer } from './selectors';

export interface EngineContext {
  rng: Rng;
  /** Relógio do servidor em milissegundos. */
  now: number;
}

export interface EngineResult {
  state: GameState;
  events: GameEvent[];
}

/**
 * Cópia de trabalho de uma transição. As regras alteram o rascunho livremente; se qualquer
 * uma lançar erro, ele é descartado e o estado original permanece intacto. É isso que torna
 * toda ação (inclusive negociação e falência) atômica.
 */
export class Draft {
  readonly state: GameState;
  readonly events: GameEvent[] = [];
  readonly rng: Rng;
  readonly now: number;

  constructor(state: GameState, context: EngineContext) {
    this.state = structuredClone(state);
    this.rng = context.rng;
    this.now = context.now;
  }

  emit(body: GameEventBody): void {
    this.state.eventSeq += 1;
    this.events.push({ ...structuredClone(body), seq: this.state.eventSeq, at: this.now });
  }

  nextId(prefix: string): string {
    this.state.nextId += 1;
    return `${prefix}${this.state.nextId}`;
  }

  /** Único ponto em que dinheiro muda de mãos. O total do jogo se conserva a cada chamada. */
  transfer(from: Party, to: Party, amount: Money, reason: MoneyReason, propertyId?: PropertyId, inFestival = false): void {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new Error(`Valor inválido em transferência: ${amount}`);
    }
    if (amount === 0) return;

    if (from === 'BANK') {
      this.withdrawFromBank(amount);
    } else {
      const payer = getPlayer(this.state, from);
      if (payer.cash < amount) {
        throw new RuleError('INSUFFICIENT_FUNDS', 'Saldo insuficiente para essa operação.');
      }
      payer.cash -= amount;
    }

    if (to === 'BANK') this.state.bank.cash += amount;
    else getPlayer(this.state, to).cash += amount;

    this.emit({ type: 'MONEY', from, to, amount, reason, ...(propertyId ? { propertyId } : {}), ...(inFestival ? { inFestival } : {}) });
  }

  private withdrawFromBank(amount: Money): void {
    const { bank } = this.state;
    if (bank.cash < amount) {
      const missing = amount - bank.cash;
      bank.issued += missing;
      bank.cash += missing;
    }
    bank.cash -= amount;
  }

  finish(): EngineResult {
    this.state.version += 1;
    return { state: this.state, events: this.events };
  }
}
