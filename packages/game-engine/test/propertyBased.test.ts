import type { CardId, GameEvent, GameState, Phase } from '@rota/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CARDS, RuleError, applySystemAction, findInvariantViolations, getTitle } from '../src';
import { LATER, RUNS, arbitraryMatch, arbitraryNonsense, arbitraryState, arbitraryTurn, chooseStep, offeredActions, perform } from './arbitraries';
import { referee } from './refereeMatch';

/** Sem limite de tempo próprio: com milhares de casos, quem decide quando parar é quem pediu. */
const NO_LIMIT = 0;

const totalMoney = (state: GameState): number =>
  state.bank.cash + Object.values(state.players).reduce((sum, { cash }) => sum + cash, 0);

/** A fase que o texto de docs/ARCHITECTURE.md manda, escrita sem olhar o `settle()`. */
function expectedPhase(state: GameState): Phase {
  if (state.result) return 'GAME_OVER';
  if (state.debts.length > 0) return 'DEBT_RESOLUTION';
  if (state.auction) return 'AUCTION';
  if (state.pendingPurchase) return 'WAITING_FOR_PURCHASE_DECISION';
  if (state.hasRolled && !state.extraRoll) return 'PROPERTY_MANAGEMENT';
  return state.players[state.currentPlayerId]!.jailed ? 'JAIL_DECISION' : 'WAITING_FOR_ROLL';
}

/**
 * O que a mesa tem, sem o banco: dinheiro, títulos a preço de tabela (hipotecado, a metade que falta) e construções
 * pelo que custaram.
 */
function tableWealth(state: GameState): number {
  let wealth = Object.values(state.players).reduce((sum, { cash }) => sum + cash, 0);
  for (const [id, { ownerId, mortgaged, level }] of Object.entries(state.properties)) {
    if (!ownerId) continue;
    const title = getTitle(id);
    wealth += mortgaged ? title.price / 2 : title.price;
    if (title.kind === 'LAND') wealth += (level === 5 ? state.ruleset.economy.housesPerHotel + 1 : level) * title.buildCost;
  }
  return wealth;
}

type Money = Extract<GameEvent, { type: 'MONEY' }>;

/** Quanto cada pagamento muda a riqueza da mesa, segundo o livro. Entre jogadores, nada muda: só troca de mãos. */
function expectedChange({ from, to, amount, reason, propertyId }: Money): number {
  if (from !== 'BANK' && to !== 'BANK') return 0;
  const price = propertyId ? getTitle(propertyId).price : 0;
  switch (reason) {
    case 'SALARY':
    case 'BONUS':
    case 'SQUARE_PRIZE':
    case 'DEAL_BALANCE':
      return amount;
    case 'CARD':
      return from === 'BANK' ? amount : -amount;
    case 'TAX':
    case 'BAIL':
    case 'TRANSFER_FEE':
      return -amount;
    // Pelo preço de tabela, dinheiro vira título ou construção do mesmo valor.
    case 'PURCHASE':
    case 'BUILD':
    case 'MORTGAGE':
      return 0;
    case 'AUCTION':
      return price - amount;
    // O banco paga metade do que a construção custou, e a outra metade se perde.
    case 'BUILDING_SALE':
      return -amount;
    // Só os juros se perdem.
    case 'REDEEM':
      return price / 2 - amount;
    default:
      throw new Error(`o livro não prevê ${reason} com o banco`);
  }
}

const effectOf = (id: CardId) => CARDS.find((card) => card.id === id)!.effect;

describe('propriedades, em partidas quaisquer', () => {
  it('nenhuma sequência de ações quebra os invariantes, a fase nem a conta do dinheiro', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryState, arbitraryTurn, (start, choices) => {
        const money = totalMoney(start);
        let state = start;
        for (const [i, choice] of choices.entries()) {
          if (state.phase === 'GAME_OVER') return;
          const step = chooseStep(state, choice);
          const before = state;
          const { events, ...result } = perform(state, step, choice.seed, LATER * (i + 1));
          state = result.state;
          expect(findInvariantViolations(state)).toEqual([]);
          expect(state.phase).toBe(expectedPhase(state));
          expect(totalMoney(state)).toBe(money);
          for (const { cash } of Object.values(state.players)) expect(Number.isSafeInteger(cash) && cash >= 0).toBe(true);
          expect(events.map(({ seq }) => seq)).toEqual(events.map((_, n) => before.eventSeq + 1 + n));
          // Se quem jogava saiu, a vez só passa depois da dívida ou do leilão que ficou aberto.
          const isWaiting = ['GAME_OVER', 'DEBT_RESOLUTION', 'AUCTION'].includes(state.phase);
          if (!isWaiting) expect(state.players[state.currentPlayerId]!.status).toBe('ACTIVE');
        }
      }),
      RUNS,
    );
  });

  it('a mesa só fica mais rica ou mais pobre pelo que o livro diz, e a carta vale o que está escrito nela', { timeout: NO_LIMIT }, async () => {
    let steady = 0;
    let cards = 0;
    await fc.assert(
      fc.property(arbitraryState, arbitraryTurn, (start, choices) => {
        let state = start;
        for (const [i, choice] of choices.entries()) {
          if (state.phase === 'GAME_OVER') return;
          const before = state;
          const { events, ...result } = perform(state, chooseStep(state, choice), choice.seed, LATER * (i + 1));
          state = result.state;
          // Quem sai devolve ao banco títulos e construções inteiros: outra conta, que o juiz faz.
          if (events.some(({ type }) => type === 'PLAYER_ELIMINATED')) continue;
          const payments = events.filter((event): event is Money => event.type === 'MONEY');
          const change = payments.reduce((sum, payment) => sum + expectedChange(payment), 0);
          expect(tableWealth(state) - tableWealth(before)).toBe(change);
          if (change === 0) steady += 1;

          for (const [n, event] of events.entries()) {
            if (event.type !== 'CARD_DRAWN') continue;
            const effect = effectOf(event.cardId);
            if (effect.type !== 'RECEIVE' && effect.type !== 'PAY') continue;
            const payment = events.slice(n + 1).find((later) => later.type === 'MONEY' || later.type === 'DEBT_PENDING');
            const amount = payment?.type === 'MONEY' ? payment.amount : payment?.type === 'DEBT_PENDING' ? payment.debt.amount : null;
            expect(amount).toBe(effect.amount);
            cards += 1;
          }
        }
      }),
      RUNS,
    );
    // Sem estes dois casos a propriedade passaria sem provar nada.
    expect(steady).toBeGreaterThan(100);
    expect(cards).toBeGreaterThan(5);
  });

  it('o juiz, que escreveu o livro de novo sem olhar o mecanismo, concorda com cada evento de qualquer mesa', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryMatch, ({ hasClock, ...match }) => {
        referee({ ...match, ...(hasClock ? { timeLimitMs: 3_600_000 } : {}) });
      }),
      RUNS,
    );
  });

  it('o que a tela oferece, as regras aceitam', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryState, fc.nat(), (state, seed) => {
        for (const step of offeredActions(state)) {
          try {
            perform(state, step, seed, LATER);
          } catch (error) {
            expect.fail(`${step.by} ${JSON.stringify(step.action)} foi oferecida em ${state.phase} e recusada: ${String(error)}`);
          }
        }
      }),
      RUNS,
    );
  });

  it('sempre há o que fazer: a mesa não trava', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryState, (state) => {
        expect(offeredActions(state).length).toBeGreaterThan(0);
      }),
      RUNS,
    );
  });

  it('a mesma ação, com o mesmo sorteio e a mesma hora, dá sempre o mesmo resultado, e não toca no estado de antes', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryState, arbitraryTurn, (state, [choice]) => {
        const step = chooseStep(state, choice!);
        const untouched = JSON.stringify(state);
        const once = perform(state, step, choice!.seed, LATER);
        expect(perform(state, step, choice!.seed, LATER)).toEqual(once);
        expect(JSON.stringify(state)).toBe(untouched);
        // O que vai para o banco e volta continua sendo a mesma partida.
        expect(perform(JSON.parse(untouched) as GameState, step, choice!.seed, LATER)).toEqual(once);
      }),
      RUNS,
    );
  });

  it('acertar de novo o que já está certo não muda nada', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryState, fc.boolean(), (start, running) => {
        const context = { rng: { int: () => expect.fail('acertar os relógios não sorteia') }, now: LATER };
        const set = { type: 'SET_TIMERS', clockRunning: running, auctionRunning: running } as const;
        const { state } = applySystemAction(start, set, context);
        const again = applySystemAction(state, set, context);
        expect(again.events).toEqual([]);
        expect({ ...again.state, version: 0 }).toEqual({ ...state, version: 0 });
      }),
      RUNS,
    );
  });

  it('uma ação sem sentido é recusada com explicação ou deixa a mesa inteira, e nunca quebra', { timeout: NO_LIMIT }, async () => {
    await fc.assert(
      fc.property(arbitraryState, fc.array(arbitraryNonsense, { minLength: 5, maxLength: 20 }), (state, attempts) => {
        const untouched = JSON.stringify(state);
        for (const step of attempts) {
          if (!state.players[step.by]) continue;
          try {
            const result = perform(state, step, 1, LATER);
            expect(findInvariantViolations(result.state)).toEqual([]);
          } catch (error) {
            if (!(error instanceof RuleError)) throw error;
            expect(error.message.length).toBeGreaterThan(10);
          }
        }
        expect(JSON.stringify(state)).toBe(untouched);
      }),
      RUNS,
    );
  });
});
