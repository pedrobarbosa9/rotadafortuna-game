import type { GameEvent } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { previewRaise, toPublicState, unpayableAmount } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

describe('casas financeiras', () => {
  it('paga a restituição', () => {
    expect(new TestGame().roll('a', 4, 2).player('a').cash).toBe(CASH + 80_000);
  });

  it('cobra a malha fina', () => {
    expect(new TestGame().place('a', 31).roll('a', 4, 3).player('a').cash).toBe(CASH - 120_000);
  });

  it('o banco emite dinheiro em vez de quebrar', () => {
    const game = new TestGame();
    game.setCash('b', game.player('b').cash + game.state.bank.cash);
    expect(game.state.bank.cash).toBe(0);
    game.roll('a', 4, 2);
    expect(game.player('a').cash).toBe(CASH + 80_000);
    expect(game.state.bank).toMatchObject({ cash: 0, issued: 80_000 });
  });
});

describe('hipoteca', () => {
  it('paga metade do preço e mantém a posse', () => {
    const game = new TestGame().give('a', 'urca').act('a', { type: 'MORTGAGE', propertyId: 'urca' });
    expect(game.player('a').cash).toBe(CASH + 180_000);
    expect(game.property('urca')).toMatchObject({ ownerId: 'a', mortgaged: true });
  });

  it('aceita empresas', () => {
    const game = new TestGame().give('a', 'saci').act('a', { type: 'MORTGAGE', propertyId: 'saci' });
    expect(game.player('a').cash).toBe(CASH + 80_000);
  });

  it('é resgatada por seu valor mais 20%', () => {
    const game = new TestGame().give('a', 'urca').mortgaged('urca').act('a', { type: 'REDEEM', propertyId: 'urca' });
    expect(game.player('a').cash).toBe(CASH - 216_000);
    expect(game.property('urca').mortgaged).toBe(false);
  });

  it('recusa repetição, título alheio e grupo com construções', () => {
    const game = new TestGame().give('a', 'urca').mortgaged('urca').give('b', 'saci').giveGroup('a', 'belem', 1);
    expectRule('MORTGAGED', () => game.act('a', { type: 'MORTGAGE', propertyId: 'urca' }));
    expectRule('NOT_OWNER', () => game.act('a', { type: 'MORTGAGE', propertyId: 'saci' }));
    expectRule('HAS_BUILDINGS', () => game.act('a', { type: 'MORTGAGE', propertyId: 'umarizal' }));
    expectRule('UNKNOWN_PROPERTY', () => game.act('a', { type: 'MORTGAGE', propertyId: 'nada' }));
  });

  it('só vale na vez do jogador', () => {
    const game = new TestGame().give('b', 'urca');
    expectRule('NOT_YOUR_TURN', () => game.act('b', { type: 'MORTGAGE', propertyId: 'urca' }));
  });

  it('recusa resgate sem saldo', () => {
    const game = new TestGame().give('a', 'urca').mortgaged('urca').setCash('a', 215_999);
    expectRule('INSUFFICIENT_FUNDS', () => game.act('a', { type: 'REDEEM', propertyId: 'urca' }));
  });

  it('não torna o título livre: visitante não recebe oferta de compra', () => {
    const game = new TestGame().give('b', 'umarizal').mortgaged('umarizal').roll('a', 1, 2);
    expect(game.state.pendingPurchase).toBeNull();
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
  });
});

describe('dívida', () => {
  /** "b" tem hotéis em Salvador; "a" vai parar no Rio Vermelho devendo 500.000. */
  const inDebt = (cash: number): TestGame =>
    new TestGame({ players: 3 }).setCash('a', cash).giveGroup('b', 'salvador', 5);

  it('não deixa saldo negativo: a cobrança fica pendente', () => {
    const game = inDebt(100_000).give('a', 'lago-sul', 'asa-sul', 'urca').roll('a', 3, 4);
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    expect(game.player('a').cash).toBe(100_000);
    expect(game.state.debts[0]).toMatchObject({ debtorId: 'a', creditorId: 'b', amount: 500_000 });
  });

  it('é quitada depois de levantar recursos, e o turno continua', () => {
    const game = inDebt(100_000).give('a', 'lago-sul', 'asa-sul', 'urca').roll('a', 3, 4);
    expectRule('INSUFFICIENT_FUNDS', () => game.act('a', { type: 'PAY_DEBT' }));
    expectRule('WRONG_PHASE', () => game.act('a', { type: 'END_TURN' }));
    game.act('a', { type: 'MORTGAGE', propertyId: 'lago-sul' }).act('a', { type: 'MORTGAGE', propertyId: 'asa-sul' });
    game.act('a', { type: 'PAY_DEBT' });
    expect(game.player('a').cash).toBe(0);
    expect(game.player('b').cash).toBe(CASH + 500_000);
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
  });

  it('recusa falência enquanto ainda dá para pagar', () => {
    const game = inDebt(100_000).give('a', 'lago-sul', 'asa-sul', 'urca').roll('a', 3, 4);
    expectRule('CAN_STILL_PAY', () => game.act('a', { type: 'DECLARE_BANKRUPTCY' }));
  });

  it('só o devedor age, e não pode investir', () => {
    const game = inDebt(100_000).giveGroup('a', 'belem').roll('a', 3, 4);
    expectRule('WRONG_PHASE', () => game.act('b', { type: 'PAY_DEBT' }));
    expectRule('WRONG_PHASE', () => game.act('a', { type: 'BUILD', propertyId: 'umarizal' }));
  });

  it('levanta só o que falta e paga em uma jogada, exatamente como mostrou antes', () => {
    // 500 mil a pagar, 100 mil em caixa: as hipotecas vêm antes das casas.
    const game = inDebt(100_000).give('a', 'lago-sul', 'asa-sul', 'saci').giveGroup('a', 'belem', 2).roll('a', 3, 4);
    const before = game.state;
    const preview = previewRaise(toPublicState(before), 'a');
    expect(game.state).toBe(before);
    game.act('a', { type: 'RAISE_AND_PAY' });
    const did = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'MORTGAGED' || event.type === 'BUILDING_SOLD' ? [`${event.type} ${event.propertyId}`] : []));
    expect(did(preview)).toEqual(did(game.lastEvents));
    expect(did(preview).slice(0, 2)).toEqual(['MORTGAGED lago-sul', 'MORTGAGED asa-sul']);
    expect(game.state.debts).toEqual([]);
    expect(game.player('b').cash).toBe(CASH + 500_000);
    expect(game.state.phase).toBe('PROPERTY_MANAGEMENT');
  });

  it('não vende nada de quem não conseguiria pagar, nem de quem não deve', () => {
    const game = inDebt(100_000).give('a', 'saci').roll('a', 3, 4);
    expectRule('CANNOT_PAY', () => game.act('a', { type: 'RAISE_AND_PAY' }));
    expect(previewRaise(game.state, 'a')).toEqual([]);
    expectRule('WRONG_PHASE', () => game.act('b', { type: 'RAISE_AND_PAY' }));
    expect(previewRaise(game.state, 'b')).toEqual([]);
  });

  it('pode ser resolvida com uma negociação', () => {
    const game = inDebt(400_000).give('a', 'saci').roll('a', 3, 4);
    game.act('a', {
      type: 'PROPOSE_TRADE',
      toId: 'c',
      offer: { cash: 0, propertyIds: ['saci'], cardIds: [] },
      request: { cash: 150_000, propertyIds: [], cardIds: [] },
      acknowledgeMortgages: false,
    });
    const tradeId = game.state.trades[0]!.id;
    game.act('c', { type: 'ACCEPT_TRADE', tradeId, acknowledgeMortgages: false }).act('a', { type: 'PAY_DEBT' });
    expect(game.player('a').cash).toBe(50_000);
  });
});

describe('falência', () => {
  it('com credor jogador transfere saldo, títulos, hipotecas e cartas', () => {
    const game = new TestGame({ players: 3 })
      .setCash('a', 30_000)
      .give('a', 'saci', 'umarizal')
      .mortgaged('saci')
      .holdCard('a', 'op-habeas-corpus')
      .giveGroup('b', 'salvador', 5)
      .roll('a', 3, 4)
      .act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.player('a')).toMatchObject({ status: 'BANKRUPT', cash: 0, heldCards: [], eliminationOrder: 1 });
    expect(game.player('b').cash).toBe(CASH + 30_000);
    expect(game.player('b').heldCards).toEqual(['op-habeas-corpus']);
    expect(game.property('saci')).toEqual({ ownerId: 'b', mortgaged: true, level: 0 });
    expect(game.property('umarizal')).toEqual({ ownerId: 'b', mortgaged: false, level: 0 });
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('liquida as construções do falido e entrega o valor ao credor', () => {
    const game = new TestGame({ players: 3 })
      .setCash('a', 0)
      .giveGroup('a', 'belem', 1)
      .giveGroup('b', 'brasilia', 5)
      .place('a', 32)
      .roll('a', 4, 3)
      .act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.player('b').cash).toBe(CASH + 2 * 25_000);
    expect(game.state.bank.houses).toBe(48);
    expect(game.property('umarizal')).toMatchObject({ ownerId: 'b', level: 0 });
  });

  it('com o banco devolve construções, títulos livres e cartas ao baralho', () => {
    const game = new TestGame({ players: 3 })
      .setCash('a', 10_000)
      .give('a', 'saci')
      .mortgaged('saci')
      .holdCard('a', 'co-advogada')
      .place('a', 31)
      .roll('a', 4, 3)
      .act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.player('a')).toMatchObject({ status: 'BANKRUPT', cash: 0 });
    expect(game.property('saci')).toEqual({ ownerId: null, mortgaged: false, level: 0 });
    expect(game.state.decks.CONTRATEMPO.discard).toContain('co-advogada');
  });

  it('impede qualquer ação do falido', () => {
    const game = new TestGame({ players: 3 }).setCash('a', 0).place('a', 31).roll('a', 4, 3);
    game.act('a', { type: 'DECLARE_BANKRUPTCY' });
    expectRule('ELIMINATED', () => game.roll('a', 1, 2));
  });

  it('com dois jogadores encerra a partida e declara o vencedor', () => {
    const game = new TestGame().setCash('a', 0).place('a', 31).roll('a', 4, 3);
    game.act('a', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.state.phase).toBe('GAME_OVER');
    expect(game.state.result).toMatchObject({ winnerId: 'b', reason: 'LAST_STANDING' });
    expect(game.state.result!.standings.map((item) => item.playerId)).toEqual(['b', 'a']);
    expectRule('GAME_OVER', () => game.roll('b', 1, 2));
  });
});

describe('várias pessoas devendo pela mesma carta', () => {
  /** A carta da "a" cobra 30 mil de cada um. Quem não tem saldo resolve primeiro, um de cada vez. */
  const collect = (game: TestGame): TestGame => game.stackCard('op-bolao').place('a', 15).roll('a', 1, 2);

  it('pagar não solta quem está detido: só a fiança solta', () => {
    const game = new TestGame({ players: 3 }).jail('b', 1).setCash('b', 0).give('b', 'saci');
    collect(game);
    game.act('b', { type: 'MORTGAGE', propertyId: 'saci' }).act('b', { type: 'PAY_DEBT' });
    expect(game.has('RELEASED')).toBe(false);
    expect(game.player('b')).toMatchObject({ jailed: true, jailAttempts: 1, cash: 50_000 });
    // E pagar por uma carta não é pagar aluguel: a classificação do fim mostra os dois separados.
    expect([game.player('b').stats.rentPaid, game.player('a').stats.rentReceived]).toEqual([0, 0]);
  });

  it('cada um só vê, paga e declara falência pela própria dívida', () => {
    const game = new TestGame({ players: 3 }).setCash('b', 0).setCash('c', 0).give('b', 'saci');
    collect(game);
    // A "c" também está sem nada, mas a vez de resolver é da "b".
    expect(unpayableAmount(game.state, 'c')).toBe(0);
    expect(unpayableAmount(game.state, 'b')).toBe(0);
    expectRule('WRONG_PHASE', () => game.act('c', { type: 'DECLARE_BANKRUPTCY' }));
    expectRule('WRONG_PHASE', () => game.act('a', { type: 'PAY_DEBT' }));
    game.act('b', { type: 'MORTGAGE', propertyId: 'saci' }).act('b', { type: 'PAY_DEBT' });
    expect(unpayableAmount(game.state, 'c')).toBe(30_000);
    game.act('c', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', debts: [] });
    expect(unpayableAmount(game.state, 'c')).toBe(0);
  });

  it('se quem ia receber abandona, ninguém mais deve, e os bens dela vão para o banco, e não para o devedor', () => {
    const game = collect(new TestGame({ players: 3 }).setCash('b', 0).give('b', 'saci').give('a', 'urca'));
    expect(game.state.debts[0]).toMatchObject({ debtorId: 'b', creditorId: 'a' });
    game.system({ type: 'ABANDON', playerId: 'a' });
    expect(game.property('urca').ownerId).toBeNull();
    expect(game.state).toMatchObject({ debts: [], phase: 'WAITING_FOR_ROLL', currentPlayerId: 'b' });
    expect(game.player('b').cash).toBe(0);
  });

  it('se um devedor abandona enquanto outro resolve, os bens dele pagam quem ia receber', () => {
    const game = collect(new TestGame({ players: 4 }).setCash('b', 0).give('b', 'saci').give('c', 'urca'));
    expect(game.state.debts.map(({ debtorId }) => debtorId)).toEqual(['b', 'c', 'd']);
    game.system({ type: 'ABANDON', playerId: 'c' });
    expect(game.property('urca').ownerId).toBe('a');
    expect(game.state.debts.map(({ debtorId }) => debtorId)).toEqual(['b', 'd']);
  });
});
