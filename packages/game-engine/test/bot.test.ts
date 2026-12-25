import type { GameState, TradeSide } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import {
  actingPlayerId,
  applyAction,
  createGame,
  createRuleset,
  findInvariantViolations,
  nextBotMove,
  plainBotMove,
  toPublicState,
  tradeEstimate,
  PRESETS,
  type BotTable,
} from '../src';
import { TestGame, chooseRandomMove, seededRng } from '../src/testing';

const side = (cash = 0, propertyIds: string[] = [], cardIds: string[] = []): TradeSide => ({ cash, propertyIds, cardIds });
const onlyBots = (...ids: string[]): BotTable => ({ isBot: (id) => ids.includes(id) });
/** Um sorteio que sempre dá o mesmo, para a escolha não depender de sorte. */
const always = (value: number) => ({ int: () => value });

/** Propõe de `a` para o bot `b` e devolve o que ele responde. */
function answerTo(game: TestGame, offer: TradeSide, request: TradeSide, table = onlyBots('b')) {
  game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer, request, acknowledgeMortgages: true });
  return nextBotMove(toPublicState(game.state), always(1), table)!.action.type;
}

describe('valor estimado de uma troca', () => {
  const estimate = (game: TestGame, offer: TradeSide, request: TradeSide) =>
    tradeEstimate(game.state, { fromId: 'a', toId: 'b', offer, request });

  it('peças parecidas se equivalem; muito dinheiro por pouco favorece quem recebe', () => {
    const game = new TestGame().give('a', 'pelourinho').give('b', 'rio-vermelho');
    expect(estimate(game, side(0, ['pelourinho']), side(0, ['rio-vermelho'])).favors).toBeNull();
    expect(estimate(game, side(900_000), side(0, ['rio-vermelho'])).favors).toBe('b');
    expect(estimate(game, side(1_000), side(0, ['rio-vermelho'])).favors).toBe('a');
  });

  it('a peça que completa um grupo vale mais do que a mesma peça para quem não o completa', () => {
    const loose = new TestGame().give('b', 'cidade-velha');
    const completes = new TestGame().give('b', 'cidade-velha').give('a', 'umarizal');
    const price = (game: TestGame) => estimate(game, side(100_000), side(0, ['cidade-velha'])).request;
    expect(price(completes)).toBeGreaterThan(price(loose));
  });

  it('hipoteca derruba o valor, e a carta de saída vale a fiança', () => {
    const free = new TestGame().give('b', 'cidade-velha');
    const mortgaged = new TestGame().give('b', 'cidade-velha').mortgaged('cidade-velha');
    const price = (game: TestGame) => estimate(game, side(100_000), side(0, ['cidade-velha'])).request;
    expect(price(mortgaged)).toBeLessThan(price(free));

    free.holdCard('b', 'op-habeas-corpus');
    expect(estimate(free, side(100_000), side(0, [], ['op-habeas-corpus'])).request).toBe(free.state.ruleset.economy.bail);
  });

  it('conta a conta: preço, três visitas de aluguel e, para o hipotecado, o resgate e a taxa', () => {
    // Um terreno sozinho: 70 mil mais três aluguéis de 5 mil, iguais para os dois lados.
    const alone = new TestGame().give('b', 'cidade-velha');
    expect(estimate(alone, side(1), side(0, ['cidade-velha'])).request).toBe(85_000);
    // Hipotecado: menos 42 mil do resgate, em que já estão os juros, e menos 3.500 da taxa de quem recebe.
    alone.mortgaged('cidade-velha');
    expect(estimate(alone, side(1), side(0, ['cidade-velha'])).request).toBe(39_500);
    // Completa Belém para `a`: na mão dele rende também a dobra da outra peça (10 e 14 mil por visita, em vez de só 7).
    const pair = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    const forGiver = 70_000 + 3 * 5_000;
    const forTaker = 70_000 + 3 * (2 * 5_000 + 2 * 7_000 - 7_000);
    expect(estimate(pair, side(1), side(0, ['cidade-velha'])).request).toBe((forGiver + forTaker) / 2);
  });

  it('empresas rendem pelo dado médio e pelo multiplicador de quantas a pessoa terá', () => {
    const game = new TestGame().give('a', 'saci').give('b', 'boto');
    const [one, two] = game.state.ruleset.economy.companyMultipliers as [number, number];
    const forGiver = 200_000 + 3 * 7 * 3_300 * one;
    const forTaker = 200_000 + 3 * 7 * ((2_500 + 3_300) * two - 2_500 * one);
    expect(estimate(game, side(1), side(0, ['boto'])).request).toBe(Math.round((forGiver + forTaker) / 2));
  });

  it('o que a pessoa entrega na mesma troca não conta como dela', () => {
    // `a` troca uma peça de Belém pela outra: não completa grupo nenhum.
    const game = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    expect(estimate(game, side(0, ['umarizal']), side(0, ['cidade-velha']))).toEqual({ offer: 111_000, request: 85_000, favors: 'b' });
  });

  it('até 15% de diferença, os lados se equivalem', () => {
    const game = new TestGame().holdCard('b', 'op-habeas-corpus');
    const favors = (cash: number) => estimate(game, side(cash), side(0, [], ['op-habeas-corpus'])).favors;
    // A carta vale a fiança, 50 mil. O limite conta sobre o lado maior.
    expect([42_499, 42_500, 58_823, 58_824].map(favors)).toEqual(['a', null, null, 'b']);
  });
});

describe('bot', () => {
  it('não entrega dinheiro nem carta de graça: o que ele dá conta, seja o que for', () => {
    const game = () => new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    expect(answerTo(game(), side(0, ['umarizal']), side(1_200_000))).toBe('DECLINE_TRADE');
    expect(answerTo(game(), side(1_000), side(0, ['cidade-velha']))).toBe('DECLINE_TRADE');
    expect(answerTo(game(), side(900_000), side(0, ['cidade-velha']))).toBe('ACCEPT_TRADE');
  });

  it('não gasta o que o deixaria sem reserva, mesmo em um bom negócio', () => {
    const game = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha').setCash('b', 260_000);
    expect(answerTo(game, side(0, ['umarizal']), side(50_000))).toBe('DECLINE_TRADE');
  });

  it('na meta, espera a próxima vez em vez de construir e sair dela', () => {
    const next = (worthGoal: number) => {
      const game = new TestGame({ worthGoal }).giveGroup('a', 'belem').setCash('a', 2_000_000).place('a', 0).roll('a', 4, 6);
      expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
      return nextBotMove(game.state, seededRng(1), onlyBots('a'))!.action.type;
    };
    expect(next(10_000_000)).toBe('BUILD');
    expect(next(2_000_000)).toBe('END_TURN');
  });

  it('no lugar de uma pessoa, não negocia: uma troca não tem volta', () => {
    const game = new TestGame().give('a', 'umarizal').give('b', 'cidade-velha');
    const table = { ...onlyBots('b'), isStandIn: () => true };
    expect(answerTo(game, side(900_000), side(0, ['cidade-velha']), table)).toBe('DECLINE_TRADE');
  });

  it('pede a peça que falta uma vez, e não insiste enquanto a mesa não deixar', () => {
    const game = new TestGame().give('a', 'cidade-velha').give('b', 'umarizal').roll('a', 4, 6);
    const view = toPublicState({ ...game.state, phase: 'PROPERTY_MANAGEMENT', pendingPurchase: null });
    const move = (table: Partial<BotTable>) => nextBotMove(view, always(0), { ...onlyBots('a'), ...table })!.action;
    expect(move({})).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', request: { propertyIds: ['umarizal'] } });
    expect(move({ mayOffer: () => false })).toEqual({ type: 'END_TURN' });
    expect(move({ isStandIn: () => true })).toEqual({ type: 'END_TURN' });
  });

  it('não oferece uma fiança que o saldo não cobre, por maior que a mesa a tenha escolhido', () => {
    const decide = (cash: number, attempts = 0) => {
      const game = new TestGame({ rules: { bail: 300_000 } }).setCash('a', cash).jail('a', attempts);
      return nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))!.action.type;
    };
    expect(decide(299_000)).toBe('ROLL');
    expect(decide(300_000)).toBe('PAY_BAIL');
    // Sem mais tentativas ela é obrigatória, e vira uma dívida a resolver.
    expect(decide(10_000, 3)).toBe('PAY_BAIL');
  });

  it('espera quando a vez é de gente', () => {
    const game = new TestGame({ players: 3 });
    expect(nextBotMove(toPublicState(game.state), always(0), onlyBots('b', 'c'))).toBeNull();
    expect(plainBotMove(toPublicState(game.state), onlyBots('b', 'c'))).toBeNull();
    expect(nextBotMove(toPublicState(game.state), always(0), onlyBots('a'))).toEqual({ playerId: 'a', action: { type: 'ROLL' } });
  });

  it('decide o mesmo com qualquer ordem de baralho: não tem como espiar', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let state = newGame(seed, 4);
      const rng = seededRng(seed);
      for (let i = 0; i < 120 && state.phase !== 'GAME_OVER'; i++) {
        const reversed = structuredClone(state);
        for (const deck of Object.values(reversed.decks)) deck.draw.reverse();
        const everyone = onlyBots(...state.order);
        const move = nextBotMove(state, seededRng(i), everyone)!;
        expect(nextBotMove(reversed, seededRng(i), everyone)).toEqual(move);
        expect(nextBotMove(toPublicState(state), seededRng(i), everyone)).toEqual(move);
        state = applyAction(state, move.playerId, move.action, { rng, now: i }).state;
      }
    }
  });

  it.each(PRESETS.map(({ id }) => id))('%s: com gente que faz qualquer coisa, nem o bot nem a saída simples são recusados', (preset) => {
    for (let seed = 1; seed <= 12; seed++) {
      const rng = seededRng(seed * 101);
      let state = newGame(seed, 2 + (seed % 5), preset);
      const bots = onlyBots(...state.order.filter((_, i) => i % 2 === 0));
      for (let i = 0; i < 700 && state.phase !== 'GAME_OVER'; i++) {
        const plain = plainBotMove(toPublicState(state), bots);
        const chosen = nextBotMove(toPublicState(state), rng, bots);
        // As duas concordam sobre haver ou não o que fazer: senão a mesa pararia, ou alguém jogaria por uma pessoa.
        expect(plain === null).toBe(chosen === null);
        if (plain) expect(() => applyAction(state, plain.playerId, plain.action, { rng: seededRng(i), now: i })).not.toThrow();
        const { playerId, action } = chosen ?? humanMove(state, bots, rng);
        if (!chosen) expect(bots.isBot(actingPlayerId(state) ?? '')).toBe(false);
        state = applyAction(state, playerId, action, { rng, now: i }).state;
        expect(findInvariantViolations(state)).toEqual([]);
      }
    }
  });
});

function humanMove(state: GameState, bots: BotTable, rng: ReturnType<typeof seededRng>) {
  for (let i = 0; i < 400; i++) {
    const move = chooseRandomMove(state, rng);
    if (!bots.isBot(move.playerId)) return move;
  }
  throw new Error(`ninguém para jogar na fase ${state.phase}`);
}

function newGame(seed: number, players: number, preset = 'classica'): GameState {
  const { rules } = PRESETS.find(({ id }) => id === preset)!;
  return createGame(
    {
      id: `bot-${seed}`,
      ruleset: createRuleset(rules),
      timeLimitMs: null,
      worthGoal: null,
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: 'coral', pawn: 'jangada' }) as never),
    },
    { rng: seededRng(seed), now: 0 },
  ).state;
}
