import type { PropertyId } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

const build = (game: TestGame, propertyId: PropertyId): TestGame => game.act('a', { type: 'BUILD', propertyId });
const sell = (game: TestGame, propertyId: PropertyId): TestGame =>
  game.act('a', { type: 'SELL_BUILDING', propertyId });

/** "b" ocupa 12 terrenos no nível informado: esgota as 48 casas (4) ou os 12 hotéis (5). */
const exhaustStock = (level: number): TestGame =>
  new TestGame()
    .giveGroup('b', 'salvador', level)
    .giveGroup('b', 'recife-olinda', level)
    .giveGroup('b', 'fortaleza-natal', level)
    .giveGroup('b', 'belo-horizonte', level);

describe('construir', () => {
  it('cobra o custo do título e tira a casa do estoque', () => {
    const game = build(new TestGame().giveGroup('a', 'belem'), 'umarizal');
    expect(game.property('umarizal').level).toBe(1);
    expect(game.player('a').cash).toBe(CASH - 50_000);
    expect(game.state.bank.houses).toBe(47);
  });

  it('exige o grupo completo', () => {
    expectRule('INCOMPLETE_GROUP', () => build(new TestGame().give('a', 'umarizal'), 'umarizal'));
  });

  it('exige o grupo sem hipotecas', () => {
    const game = new TestGame().giveGroup('a', 'belem').mortgaged('cidade-velha');
    expectRule('MORTGAGED', () => build(game, 'umarizal'));
  });

  it('exige distribuição uniforme', () => {
    const game = build(new TestGame().giveGroup('a', 'salvador'), 'pelourinho');
    expectRule('UNEVEN', () => build(game, 'pelourinho'));
    build(build(game, 'barra'), 'rio-vermelho');
    expect(build(game, 'pelourinho').property('pelourinho').level).toBe(2);
  });

  it('recusa terreno alheio, empresa, falta de saldo e fora da vez', () => {
    const game = new TestGame().giveGroup('b', 'salvador').giveGroup('a', 'belem').give('a', 'saci');
    expectRule('NOT_OWNER', () => build(game, 'barra'));
    expectRule('NOT_BUILDABLE', () => build(game, 'saci'));
    expectRule('NOT_YOUR_TURN', () => game.act('b', { type: 'BUILD', propertyId: 'barra' }));
    expectRule('INSUFFICIENT_FUNDS', () => build(game.setCash('a', 49_999), 'umarizal'));
  });

  it('troca quatro casas por um hotel e devolve as casas ao estoque', () => {
    const game = new TestGame().giveGroup('a', 'belem', 4);
    expect(game.state.bank.houses).toBe(40);
    build(game, 'umarizal');
    expect(game.property('umarizal').level).toBe(5);
    expect(game.state.bank).toMatchObject({ houses: 44, hotels: 11 });
    expectRule('MAX_LEVEL', () => build(game, 'umarizal'));
  });

  it('exige quatro casas em todo o grupo antes do hotel', () => {
    const game = new TestGame().giveGroup('a', 'belem', 4).setLevel('cidade-velha', 3);
    expectRule('UNEVEN', () => build(game, 'umarizal'));
  });

  it('respeita o estoque de casas', () => {
    const game = exhaustStock(4).giveGroup('a', 'belem');
    expect(game.state.bank.houses).toBe(0);
    expectRule('NO_STOCK', () => build(game, 'umarizal'));
  });

  it('respeita o estoque de hotéis', () => {
    const game = exhaustStock(5).giveGroup('a', 'belem', 4);
    expect(game.state.bank.hotels).toBe(0);
    expectRule('NO_STOCK', () => build(game, 'umarizal'));
  });

  it('o detido pode construir na própria vez', () => {
    const game = build(new TestGame().giveGroup('a', 'belem').jail('a'), 'umarizal');
    expect(game.property('umarizal').level).toBe(1);
    expect(game.state.phase).toBe('JAIL_DECISION');
  });
});

describe('vender construções', () => {
  it('devolve metade do custo e a casa ao estoque', () => {
    const game = sell(new TestGame().giveGroup('a', 'belem', 1), 'umarizal');
    expect(game.player('a').cash).toBe(CASH + 25_000);
    expect(game.state.bank.houses).toBe(47);
  });

  it('também respeita a uniformidade', () => {
    const game = new TestGame().giveGroup('a', 'belem', 2).setLevel('umarizal', 1);
    expectRule('UNEVEN', () => sell(game, 'umarizal'));
    expect(sell(game, 'cidade-velha').property('cidade-velha').level).toBe(1);
  });

  it('troca o hotel por quatro casas do estoque', () => {
    const game = sell(new TestGame().giveGroup('a', 'belem', 5), 'umarizal');
    expect(game.property('umarizal').level).toBe(4);
    expect(game.state.bank).toMatchObject({ houses: 44, hotels: 11 });
  });

  it('sem casas no estoque, o hotel só sai vendendo o grupo inteiro', () => {
    const game = exhaustStock(4).giveGroup('a', 'belem', 5);
    expectRule('NO_STOCK', () => sell(game, 'umarizal'));
    game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'belem' });
    expect(game.player('a').cash).toBe(CASH + 10 * 25_000);
    expect(game.state.bank.hotels).toBe(12);
    expect(game.property('umarizal').level).toBe(0);
  });

  it('recusa quando não há nada construído', () => {
    const game = new TestGame().giveGroup('a', 'belem');
    expectRule('NO_BUILDINGS', () => sell(game, 'umarizal'));
    expectRule('NO_BUILDINGS', () => game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'belem' }));
  });
});
