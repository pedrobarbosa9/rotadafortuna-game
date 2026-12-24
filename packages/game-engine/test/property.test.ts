import { describe, expect, it } from 'vitest';
import { rentFor } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

describe('compra', () => {
  it('debita o preço, credita o banco e transfere o título', () => {
    const game = new TestGame().roll('a', 2, 1);
    const bank = game.state.bank.cash;
    expect(game.state.pendingPurchase).toBe('umarizal');
    game.act('a', { type: 'BUY' });
    expect(game.property('umarizal').ownerId).toBe('a');
    expect(game.player('a').cash).toBe(CASH - 90_000);
    expect(game.state.bank.cash).toBe(bank + 90_000);
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
  });

  it('permite recusar e mantém o título livre no modo tradicional', () => {
    const game = new TestGame().roll('a', 2, 1).act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.property('umarizal').ownerId).toBeNull();
    expect(game.player('a').cash).toBe(CASH);
    expect(game.state.auction).toBeNull();
  });

  it('impede compra com saldo insuficiente, mas deixa recusar', () => {
    const game = new TestGame().setCash('a', 89_999).roll('a', 2, 1);
    expectRule('INSUFFICIENT_FUNDS', () => game.act('a', { type: 'BUY' }));
    game.act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.player('a').cash).toBe(89_999);
  });

  it('permite hipotecar outro título para viabilizar a compra', () => {
    const game = new TestGame().give('a', 'lago-sul').setCash('a', 10_000).roll('a', 2, 1);
    game.act('a', { type: 'MORTGAGE', propertyId: 'lago-sul' }).act('a', { type: 'BUY' });
    expect(game.player('a').cash).toBe(10_000 + 210_000 - 90_000);
  });

  it('impede compra fora do momento e depois de encerrado o turno', () => {
    const game = new TestGame().roll('a', 2, 1).act('a', { type: 'DECLINE_PURCHASE' });
    expectRule('WRONG_PHASE', () => game.act('a', { type: 'BUY' }));
    game.act('a', { type: 'END_TURN' });
    expectRule('NOT_YOUR_TURN', () => game.act('a', { type: 'BUY' }));
  });
});

describe('aluguel de terrenos', () => {
  it('cobra automaticamente do visitante e credita o dono', () => {
    const game = new TestGame().give('b', 'rio-vermelho').roll('a', 3, 4);
    expect(game.player('a').cash).toBe(CASH - 10_000);
    expect(game.player('b').cash).toBe(CASH + 10_000);
    expect(game.player('b').stats.rentReceived).toBe(10_000);
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
  });

  it('não cobra do próprio dono', () => {
    const game = new TestGame().give('a', 'rio-vermelho').roll('a', 3, 4);
    expect(game.player('a').cash).toBe(CASH);
  });

  it('não cobra de título hipotecado', () => {
    const game = new TestGame().give('b', 'rio-vermelho').mortgaged('rio-vermelho').roll('a', 3, 4);
    expect(game.player('a').cash).toBe(CASH);
    expect(game.has('RENT_SKIPPED')).toBe(true);
  });

  it('dobra o aluguel básico com o grupo completo', () => {
    const game = new TestGame().giveGroup('b', 'salvador').roll('a', 3, 4);
    expect(game.player('a').cash).toBe(CASH - 20_000);
  });

  it('não dobra se houver hipoteca em qualquer título do grupo', () => {
    const game = new TestGame().giveGroup('b', 'salvador').mortgaged('barra').roll('a', 3, 4);
    expect(game.player('a').cash).toBe(CASH - 10_000);
  });

  it.each([
    [1, 50_000],
    [2, 135_000],
    [3, 305_000],
    [4, 400_000],
    [5, 500_000],
  ])('usa o valor do título com nível de construção %i', (level, rent) => {
    const game = new TestGame().giveGroup('b', 'salvador', level).roll('a', 3, 4);
    expect(game.player('b').cash).toBe(CASH + rent);
  });

  it('mantém o dobro no terreno vazio de um grupo que já começou a construir', () => {
    const game = new TestGame().giveGroup('b', 'salvador').setLevel('barra', 1);
    expect(rentFor(game.state, 'rio-vermelho', 7)).toBe(20_000);
    expect(rentFor(game.state, 'barra', 7)).toBe(60_000);
  });

  it('o dono detido continua recebendo', () => {
    const game = new TestGame().give('b', 'rio-vermelho').jail('b').roll('a', 3, 4);
    expect(game.player('b').cash).toBe(CASH + 10_000);
  });
});

describe('aluguel de empresas', () => {
  const companies = ['saci', 'boitata', 'uirapuru', 'iara', 'boto', 'curupira'];

  it('multiplica a soma dos dados pela taxa do título', () => {
    const game = new TestGame().give('b', 'boitata').roll('a', 3, 5);
    expect(game.player('b').cash).toBe(CASH + 8 * 2_700);
  });

  it.each([1, 2, 3, 5, 7, 10].map((multiplier, i) => [i + 1, multiplier]))(
    'com %i empresa(s) aplica multiplicador %i',
    (count, multiplier) => {
      const game = new TestGame().give('b', ...companies.slice(0, count));
      expect(rentFor(game.state, 'saci', 6)).toBe(6 * 2_500 * multiplier!);
    },
  );

  it('empresa hipotecada não cobra nem conta para o multiplicador', () => {
    const game = new TestGame().give('b', 'saci', 'boitata').mortgaged('boitata');
    expect(rentFor(game.state, 'boitata', 6)).toBe(0);
    expect(rentFor(game.state, 'saci', 6)).toBe(6 * 2_500);
  });
});

describe('cair no próprio título', () => {
  it('não cobra nada nem aparece no histórico, livre ou hipotecado', () => {
    const own = new TestGame().give('a', 'umarizal').roll('a', 1, 2);
    expect(own.lastEvents.map(({ type }) => type)).toEqual(['DICE_ROLLED', 'PLAYER_MOVED']);
    expect(own.player('a')).toMatchObject({ cash: CASH, stats: { rentPaid: 0, rentReceived: 0 } });

    const mortgaged = new TestGame().give('a', 'umarizal').mortgaged('umarizal').roll('a', 1, 2);
    expect(mortgaged.has('RENT_SKIPPED')).toBe(false);
  });
});
