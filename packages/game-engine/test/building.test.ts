import type { PropertyId } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { getPropertyActions } from '../src';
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

it('na mesa comum, vender tudo exige o grupo inteiro', () => {
  const game = new TestGame().give('a', 'pelourinho', 'barra').give('b', 'rio-vermelho');
  expectRule('NOT_OWNER', () => game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'salvador' }));
});

describe('mesa em que se constrói onde se para', () => {
  // Pelourinho fica na casa 5: a 5 passos do Início.
  const visiting = (): TestGame =>
    new TestGame({ rules: { buildRule: 'ON_VISIT' } }).give('a', 'pelourinho', 'barra').give('b', 'rio-vermelho').roll('a', 2, 3);

  it('sem o grupo, só no terreno em que o peão parou, e uma vez por parada', () => {
    const game = visiting();
    expectRule('INCOMPLETE_GROUP', () => build(game, 'barra'));
    build(game, 'pelourinho');
    expect(game.property('pelourinho').level).toBe(1);
    expect(game.player('a').cash).toBe(CASH - 60_000);
    expectRule('INCOMPLETE_GROUP', () => build(game, 'pelourinho'));
  });

  it('a parada vale antes da jogada extra e acaba quando os dados saem de novo', () => {
    const game = new TestGame({ rules: { buildRule: 'ON_VISIT' } }).give('a', 'umarizal', 'pelourinho').place('a', 1).roll('a', 1, 1);
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', openVisit: 'umarizal' });
    game.roll('a', 1, 2);
    expect(game.state.openVisit).toBeNull();
    expectRule('INCOMPLETE_GROUP', () => build(game, 'umarizal'));
  });

  it('não passa de um turno para o outro, e comprar não conta como parada', () => {
    const game = visiting().act('a', { type: 'END_TURN' });
    expect(game.state.openVisit).toBeNull();
    game.roll('b', 1, 3).act('b', { type: 'BUY' });
    expect(game.state.openVisit).toBeNull();
  });

  it('quem tem o grupo continua construindo por igual em qualquer turno, e a parada dispensa a igualdade', () => {
    const game = new TestGame({ rules: { buildRule: 'ON_VISIT' } }).giveGroup('a', 'salvador', 1).roll('a', 2, 3);
    build(game, 'pelourinho');
    expectRule('UNEVEN', () => build(game, 'pelourinho'));
    expect(build(game, 'barra').property('barra').level).toBe(2);
  });

  it('construir em outro lugar não gasta a parada', () => {
    const game = new TestGame({ rules: { buildRule: 'ON_VISIT' } }).giveGroup('a', 'belem').give('a', 'pelourinho').roll('a', 2, 3);
    build(game, 'umarizal');
    expect(game.state.openVisit).toBe('pelourinho');
    expect(build(game, 'pelourinho').property('pelourinho').level).toBe(1);
  });

  it('parar em uma empresa própria não abre obra nenhuma', () => {
    const game = new TestGame({ rules: { buildRule: 'ON_VISIT' } }).give('a', 'saci').roll('a', 1, 3);
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', openVisit: null });
  });

  it('a recusa diz os dois jeitos de construir, e só nesta mesa', () => {
    const reason = (buildRule: 'ON_VISIT' | 'FULL_GROUP') =>
      getPropertyActions(new TestGame({ rules: { buildRule } }).give('a', 'barra').state, 'a', 'barra').build.reason;
    expect(reason('ON_VISIT')).toBe('Complete o grupo de cor ou pare neste terreno para construir.');
    expect(reason('FULL_GROUP')).toBe('Complete o grupo de cor para construir.');
  });

  it('um terreno hipotecado não recebe construção nem com o peão nele', () => {
    const game = visiting().mortgaged('pelourinho');
    expectRule('MORTGAGED', () => build(game, 'pelourinho'));
  });
});

describe('mesa em que se constrói em qualquer terreno', () => {
  const free = (): TestGame => new TestGame({ rules: { buildRule: 'ANY_LAND' } }).give('a', 'pelourinho', 'barra').give('b', 'rio-vermelho');

  it('dispensa o grupo e a igualdade, mas não a vez, o saldo nem o estoque', () => {
    const game = free();
    for (let i = 0; i < 5; i++) build(game, 'pelourinho');
    expect(game.property('pelourinho').level).toBe(5);
    expectRule('MAX_LEVEL', () => build(game, 'pelourinho'));
    expectRule('NOT_YOUR_TURN', () => game.act('b', { type: 'BUILD', propertyId: 'rio-vermelho' }));
    expectRule('NOT_OWNER', () => build(game, 'rio-vermelho'));
    expectRule('INSUFFICIENT_FUNDS', () => build(game.setCash('a', 59_999), 'barra'));
  });

  it('uma casa prende só o terreno em que está: o vizinho ainda se hipoteca e se negocia', () => {
    const game = build(free(), 'pelourinho');
    expectRule('HAS_BUILDINGS', () => game.act('a', { type: 'MORTGAGE', propertyId: 'pelourinho' }));
    const offer = { cash: 0, propertyIds: ['barra'], cardIds: [] };
    const request = { cash: 50_000, propertyIds: [], cardIds: [] };
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer, request, acknowledgeMortgages: true });
    expectRule('INVALID_TRADE', () =>
      game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: { ...offer, propertyIds: ['pelourinho'] }, request, acknowledgeMortgages: true }),
    );
    expect(game.act('a', { type: 'MORTGAGE', propertyId: 'barra' }).property('barra').mortgaged).toBe(true);
    expect(build(game, 'pelourinho').property('pelourinho').level).toBe(2);
  });

  it('vende uma por uma sem olhar os vizinhos, ou tudo o que é seu no grupo', () => {
    const game = free().setLevel('pelourinho', 1).setLevel('barra', 3).setLevel('rio-vermelho', 2);
    expect(sell(game, 'pelourinho').property('pelourinho').level).toBe(0);
    game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'salvador' });
    expect(game.player('a').cash).toBe(CASH + 4 * 30_000);
    expect([game.property('barra').level, game.property('rio-vermelho').level]).toEqual([0, 2]);
    expectRule('NOT_OWNER', () => game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'belem' }));
  });

  it('na falência, as construções soltas viram dinheiro para o credor e as dos vizinhos ficam', () => {
    const game = free().setLevel('barra', 2).setLevel('rio-vermelho', 5).setCash('a', 1_000).place('a', 4).roll('a', 1, 2);
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    game.act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.lastEvents.find((event) => event.type === 'PLAYER_ELIMINATED')).toMatchObject({ creditorId: 'b', buildingsValue: 60_000 });
    expect(game.property('rio-vermelho')).toMatchObject({ ownerId: 'b', level: 5 });
    expect(game.property('barra')).toMatchObject({ ownerId: 'b', level: 0 });
  });
});
