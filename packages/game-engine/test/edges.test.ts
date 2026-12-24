import type { GameAction } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { canLiquidateGroup, getPropertyActions, rankPlayers } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

/**
 * Os limites exatos de cada regra: o último valor que passa e o primeiro que não passa. Nasceram dos testes de mutação,
 * que trocam um `<` por `<=` e veem se alguém percebe (docs/TEST_PLAN.md).
 */

const none = { cash: 0, propertyIds: [] as string[], cardIds: [] as string[] };
const propose = (toId: string, give: string, cash: number): GameAction => ({
  type: 'PROPOSE_TRADE',
  toId,
  offer: { ...none, propertyIds: [give] },
  request: { ...none, cash },
  acknowledgeMortgages: true,
});

describe('saldo exato', () => {
  it('basta para construir, resgatar e comprar, e um centavo a menos não', () => {
    const builder = new TestGame().giveGroup('a', 'belem');
    const canBuild = (cash: number) => getPropertyActions(builder.setCash('a', cash).state, 'a', 'umarizal').build.allowed;
    expect([canBuild(50_000), canBuild(49_999)]).toEqual([true, false]);

    const debtor = new TestGame().give('a', 'umarizal').mortgaged('umarizal');
    const canRedeem = (cash: number) => getPropertyActions(debtor.setCash('a', cash).state, 'a', 'umarizal').redeem.allowed;
    expect([canRedeem(54_000), canRedeem(53_999)]).toEqual([true, false]);

    expect(new TestGame().setCash('a', 90_000).roll('a', 1, 2).act('a', { type: 'BUY' }).player('a').cash).toBe(0);
    expectRule('INSUFFICIENT_FUNDS', () => new TestGame().setCash('a', 89_999).roll('a', 1, 2).act('a', { type: 'BUY' }));
  });

  it('basta para dar o lance mínimo, e quem o tem continua na disputa', () => {
    const game = new TestGame({ players: 3, rules: { auctionOnDecline: true } });
    game.setCash('b', 20_000).setCash('c', 19_999).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    // Depois deste lance o mínimo é 20 mil: `b` ainda pode, `c` não.
    game.act('a', { type: 'BID', amount: 10_000 });
    expect(game.state.phase).toBe('AUCTION');
    game.act('b', { type: 'BID', amount: 20_000 }).act('a', { type: 'PASS_BID' });
    expect(game.property('umarizal').ownerId).toBe('b');
  });

  it('um lance maior que o próprio saldo é recusado, mesmo que outra pessoa pudesse cobri-lo', () => {
    const game = new TestGame({ players: 3, rules: { auctionOnDecline: true } });
    game.setCash('b', 50_000).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    expectRule('INSUFFICIENT_FUNDS', () => game.act('b', { type: 'BID', amount: 60_000 }));
  });

  it('a taxa de um título hipotecado conta com o que a pessoa paga e com o que recebe na mesma troca', () => {
    // A taxa de Urca é 18 mil. Quem a recebe paga também 100 mil por ela.
    const buyer = (cash: number) => new TestGame().give('a', 'urca').mortgaged('urca').setCash('b', cash).act('a', propose('b', 'urca', 100_000));
    expect(buyer(118_000).state.trades).toHaveLength(1);
    expectRule('INVALID_TRADE', () => buyer(117_999));
    // Quem a pede e ainda recebe 18 mil pode não ter nada: o troco paga a taxa.
    const asker = (cash: number): GameAction => ({
      type: 'PROPOSE_TRADE',
      toId: 'b',
      offer: { ...none, propertyIds: ['umarizal'] },
      request: { ...none, cash, propertyIds: ['urca'] },
      acknowledgeMortgages: true,
    });
    const broke = () => new TestGame().give('a', 'umarizal').give('b', 'urca').mortgaged('urca').setCash('a', 0);
    expect(broke().act('a', asker(18_000)).state.trades).toHaveLength(1);
    expectRule('INVALID_TRADE', () => broke().act('a', asker(17_999)));
    // O mesmo para quem recebe a proposta: o dinheiro que vem com o título paga a taxa dele.
    const given = (cash: number): GameAction => ({
      type: 'PROPOSE_TRADE',
      toId: 'b',
      offer: { ...none, cash, propertyIds: ['urca'] },
      request: { ...none, propertyIds: ['umarizal'] },
      acknowledgeMortgages: true,
    });
    const poor = () => new TestGame().give('a', 'urca').mortgaged('urca').give('b', 'umarizal').setCash('b', 0);
    expect(poor().act('a', given(18_000)).state.trades).toHaveLength(1);
    expectRule('INVALID_TRADE', () => poor().act('a', given(17_999)));
  });
});

describe('estoque do banco', () => {
  const stock = (level: number, houses: number, hotels: number) => {
    const game = new TestGame().giveGroup('a', 'belem', level);
    Object.assign(game.state.bank, { houses, hotels });
    return getPropertyActions(game.state, 'a', 'umarizal');
  };

  it('uma casa não depende dos hotéis, e um hotel não depende das casas', () => {
    expect([stock(1, 1, 0), stock(1, 0, 1)].map(({ build }) => build.allowed)).toEqual([true, false]);
    expect([stock(4, 0, 1), stock(4, 1, 0)].map(({ build }) => build.allowed)).toEqual([true, false]);
  });

  it('para trocar o hotel são precisas exatamente as casas de um hotel; para vender casas, nenhuma', () => {
    expect([stock(5, 4, 0), stock(5, 3, 0)].map(({ sellBuilding }) => sellBuilding.allowed)).toEqual([true, false]);
    expect(stock(2, 0, 0).sellBuilding.allowed).toBe(true);
  });
});

describe('de quem é', () => {
  it('só o dono, na hora certa, vende ou resgata', () => {
    const game = new TestGame().giveGroup('b', 'belem', 1).give('b', 'urca').mortgaged('urca');
    expectRule('NOT_OWNER', () => game.act('a', { type: 'SELL_BUILDING', propertyId: 'umarizal' }));
    expectRule('NOT_OWNER', () => game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'belem' }));
    expectRule('NOT_OWNER', () => game.act('a', { type: 'REDEEM', propertyId: 'urca' }));
    expectRule('NOT_YOUR_TURN', () => game.act('b', { type: 'SELL_BUILDING', propertyId: 'umarizal' }));
    expectRule('NOT_YOUR_TURN', () => game.act('b', { type: 'LIQUIDATE_GROUP', groupId: 'belem' }));
    expectRule('NOT_YOUR_TURN', () => game.act('b', { type: 'REDEEM', propertyId: 'urca' }));
  });

  it('o que não existe ou não está hipotecado tem a sua própria explicação', () => {
    const game = new TestGame().give('a', 'urca');
    expectRule('UNKNOWN_PROPERTY', () => game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'atlantida' }));
    expectRule('UNKNOWN_PROPERTY', () => game.act('a', { type: 'BUILD', propertyId: 'atlantida' }));
    expectRule('NOT_MORTGAGED', () => game.act('a', { type: 'REDEEM', propertyId: 'urca' }));
    expect(canLiquidateGroup(new TestGame().giveGroup('a', 'belem').state, 'a', 'belem').allowed).toBe(false);
  });

  it('proposta só pode ser recusada por quem a recebeu, e nenhuma carta conta duas vezes', () => {
    const game = new TestGame({ players: 3 }).give('a', 'urca').holdCard('a', 'op-habeas-corpus').act('a', propose('b', 'urca', 10_000));
    const { id: tradeId } = game.state.trades[0]!;
    for (const player of ['a', 'c']) expectRule('INVALID_TRADE', () => game.act(player, { type: 'DECLINE_TRADE', tradeId }));
    const twice = { ...none, cardIds: ['op-habeas-corpus', 'op-habeas-corpus'] };
    expectRule('INVALID_TRADE', () => game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: twice, request: { ...none, cash: 1 }, acknowledgeMortgages: true }));
  });

  it('aceitar uma proposta deixa as outras como estavam', () => {
    const game = new TestGame({ players: 3 }).give('a', 'urca', 'batel');
    game.act('a', propose('b', 'urca', 10_000)).act('a', propose('c', 'batel', 20_000));
    const [first, second] = game.state.trades;
    game.act('b', { type: 'ACCEPT_TRADE', tradeId: first!.id, acknowledgeMortgages: true });
    expect(game.state.trades).toEqual([second]);
    game.act('a', propose('b', 'batel', 30_000)).act('c', { type: 'DECLINE_TRADE', tradeId: second!.id });
    expect(game.state.trades.map(({ request }) => request.cash)).toEqual([30_000]);
  });
});

describe('dívidas de várias pessoas', () => {
  /** `a` para na casa de Oportunidade 18 ou na de Contratempo 22 e tira a carta. */
  const draw = (card: string, players = 3) => new TestGame({ players }).stackCard(card).place('a', card.startsWith('op') ? 15 : 19);

  it('a falência de um devedor não perdoa o outro', () => {
    const game = draw('op-vaquinha').setCash('b', 0).setCash('c', 0).give('c', 'urca').roll('a', 1, 2);
    expect(game.state.debts.map(({ debtorId }) => debtorId)).toEqual(['b', 'c']);
    game.act('b', { type: 'DECLARE_BANKRUPTCY' });
    expect(game.state).toMatchObject({ phase: 'DEBT_RESOLUTION', debts: [{ debtorId: 'c', creditorId: 'a', amount: 20_000 }] });
  });

  it('se um credor sai, só o que era dele deixa de ser devido', () => {
    const game = draw('co-rodada', 4).setCash('a', 0).give('a', 'urca').roll('a', 1, 2);
    expect(game.state.debts.map(({ creditorId }) => creditorId)).toEqual(['b', 'c', 'd']);
    game.system({ type: 'ABANDON', playerId: 'c' });
    expect(game.state.debts.map(({ creditorId }) => creditorId)).toEqual(['b', 'd']);
  });

  it('só o devedor da primeira dívida pode pagar ou falir', () => {
    const game = draw('op-vaquinha').setCash('b', 0).setCash('c', 0).give('b', 'batel').give('c', 'urca').roll('a', 1, 2);
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    for (const player of ['a', 'c']) {
      expect(() => game.act(player, { type: 'PAY_DEBT' })).toThrow();
      expect(() => game.act(player, { type: 'DECLARE_BANKRUPTCY' })).toThrow();
    }
  });
});

describe('quem sai no meio', () => {
  it('leva junto a compra que não decidiu e a jogada extra', () => {
    const game = new TestGame({ players: 3 }).roll('a', 3, 3).system({ type: 'ABANDON', playerId: 'a' });
    expect(game.state).toMatchObject({ currentPlayerId: 'b', phase: 'WAITING_FOR_ROLL', extraRoll: false, pendingPurchase: null });
    const buying = new TestGame({ players: 3 }).roll('a', 1, 2).system({ type: 'ABANDON', playerId: 'a' });
    expect(buying.state).toMatchObject({ currentPlayerId: 'b', phase: 'WAITING_FOR_ROLL', pendingPurchase: null });
  });

  it('do leilão, sem ter o maior lance, não apaga o lance dos outros', () => {
    const game = new TestGame({ players: 4, rules: { auctionOnDecline: true } }).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    game.act('b', { type: 'BID', amount: 40_000 }).system({ type: 'ABANDON', playerId: 'c' });
    expect(game.state.auction!.highestBid).toEqual({ playerId: 'b', amount: 40_000 });
    game.act('a', { type: 'PASS_BID' }).system({ type: 'ABANDON', playerId: 'd' });
    // Só sobrou quem deu o lance: a saída do último concorrente encerra a disputa.
    expect(game.property('umarizal').ownerId).toBe('b');
  });
});

describe('placar final', () => {
  it('conta terrenos, empresas, casas e hotéis de cada um', () => {
    const game = new TestGame({ players: 3 }).giveGroup('a', 'belem', 2).give('a', 'saci', 'boto', 'iara').giveGroup('b', 'salvador', 5);
    const [first, second, third] = rankPlayers(game.state);
    expect([first, second, third].map((standing) => standing!.place)).toEqual([1, 2, 3]);
    expect(rankPlayers(game.state).find(({ playerId }) => playerId === 'a')).toMatchObject({ lands: 2, companies: 3, houses: 4, hotels: 0, cash: CASH });
    expect(rankPlayers(game.state).find(({ playerId }) => playerId === 'b')).toMatchObject({ lands: 3, companies: 0, houses: 0, hotels: 3 });
  });

  it('com o mesmo patrimônio e o mesmo caixa, ganha quem tem mais títulos, de qualquer tipo', () => {
    // 360 mil dos dois jeitos: Urca sozinha, ou duas empresas de 170 e 190 mil.
    const order = (few: string, many: string) =>
      rankPlayers(new TestGame().give(few, 'urca').give(many, 'boitata', 'iara').state).map(({ playerId }) => playerId);
    expect(order('a', 'b')).toEqual(['b', 'a']);
    expect(order('b', 'a')).toEqual(['a', 'b']);
  });

  it('guarda o que cada um fez na partida', () => {
    const game = new TestGame().giveGroup('a', 'belem').give('a', 'urca').roll('a', 1, 3).act('a', { type: 'BUY' });
    game.act('a', { type: 'BUILD', propertyId: 'umarizal' }).act('a', propose('b', 'urca', 10_000));
    game.act('b', { type: 'ACCEPT_TRADE', tradeId: game.state.trades[0]!.id, acknowledgeMortgages: true });
    game.act('a', { type: 'END_TURN' }).roll('b', 1, 2).act('b', { type: 'END_TURN' });
    game.place('a', 23).roll('a', 3, 4);
    expect(game.player('a').stats).toMatchObject({ purchases: 1, buildings: 1, trades: 1, rentReceived: 32_000, timesJailed: 1 });
    expect(game.player('b').stats).toMatchObject({ purchases: 0, buildings: 0, trades: 1, rentPaid: 32_000, timesJailed: 0 });
  });

  it('o título ganho em leilão conta como uma compra, só de quem o levou', () => {
    const game = new TestGame({ rules: { auctionOnDecline: true } }).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    game.act('b', { type: 'BID', amount: 10_000 }).act('a', { type: 'PASS_BID' });
    expect(game.state.properties.umarizal!.ownerId).toBe('b');
    expect([game.player('a').stats.purchases, game.player('b').stats.purchases]).toEqual([0, 1]);
  });

  it('não deixa proposta nem dívida aberta depois do fim', () => {
    const game = new TestGame({ players: 3, timeLimitMs: 60_000 }).give('a', 'urca').act('a', propose('b', 'urca', 10_000));
    game.now += 60_000;
    game.system({ type: 'TIME_UP' });
    expect(game.state).toMatchObject({ phase: 'GAME_OVER', trades: [], debts: [], auction: null, clock: null, turnTimer: null });
    expectRule('GAME_OVER', () => game.act('a', propose('b', 'urca', 10_000)));
  });
});

describe('quando o jogo paga no lugar de quem não decidiu', () => {
  /** O que o jogo hipoteca primeiro para quem deve a fiança, de 50 mil, e deixa o prazo acabar. */
  const mortgagedFirst = (cash: number, ...titles: string[]) => {
    const game = new TestGame({ timeLimitMs: 3_600_000 }).give('a', ...titles).setCash('a', cash).jail('a', 3).act('a', { type: 'PAY_BAIL' });
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    const { lastEvents } = game.runOut(1, 2);
    return lastEvents.find((event) => event.type === 'MORTGAGED')!.propertyId;
  };

  it('hipoteca o título mais barato que resolve sozinho', () => {
    // Saci vem antes no tabuleiro e paga 80 mil; Pelourinho, 55 mil, já basta.
    expect(mortgagedFirst(0, 'saci', 'pelourinho')).toBe('pelourinho');
    // Faltam exatamente os 45 mil que Umarizal paga.
    expect(mortgagedFirst(5_000, 'pelourinho', 'umarizal')).toBe('umarizal');
  });

  it('se nenhum resolve sozinho, começa pelo mais caro, para perder menos bens', () => {
    expect(mortgagedFirst(0, 'umarizal', 'cidade-velha')).toBe('umarizal');
  });

  it('sem nada a hipotecar, vende primeiro a construção mais barata que resolve sozinha', () => {
    const soldFirst = (cash: number) => {
      // Uma casa de Belém devolve 25 mil; uma de Brasília, 100 mil.
      const game = new TestGame({ timeLimitMs: 3_600_000 }).giveGroup('a', 'brasilia', 1).giveGroup('a', 'belem', 1);
      game.setCash('a', cash).jail('a', 3).act('a', { type: 'PAY_BAIL' });
      const { lastEvents } = game.runOut(1, 2);
      return lastEvents.find((event) => event.type === 'BUILDING_SOLD')!.propertyId;
    };
    expect(['cidade-velha', 'umarizal']).toContain(soldFirst(25_000));
    expect(['lago-sul', 'asa-sul']).toContain(soldFirst(0));
  });
});
