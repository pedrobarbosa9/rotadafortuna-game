import { BOT_NAMES } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { nextBotMove, styleOfBot, toPublicState, tuningOfBot, type BotStyle } from '../src';
import { BOT_STYLES } from '../src/bot/styles';
import { TestGame } from '../src/testing';

/** O que o bot `playerId` faz nesta mesa, com um dos jeitos. */
const moveOf = (game: TestGame, playerId: string, style: BotStyle) =>
  nextBotMove(toPublicState(game.state), { int: () => 0 }, { isBot: (id) => id === playerId, tuningOf: () => style.tuning })!.action;

/** O menor preço, em dinheiro, pelo qual ele entrega o que pedem. */
function priceOf(style: BotStyle, propertyId: string): number {
  for (let cash = 50_000; cash <= 1_900_000; cash += 10_000) {
    const game = new TestGame({ players: 4 }).give('a', 'pampulha', 'savassi').give('b', propertyId).setCash('a', 1_950_000);
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: { cash, propertyIds: [], cardIds: [] }, request: { cash: 0, propertyIds: [propertyId], cardIds: [] }, acknowledgeMortgages: true });
    if (moveOf(game, 'b', style).type === 'ACCEPT_TRADE') return cash;
  }
  return Infinity;
}

/** O menor dinheiro com que ele começa a construir, com um grupo na mão e aluguéis altos pela frente. */
function cashToBuild(style: BotStyle): number {
  for (let cash = 60_000; cash <= 1_500_000; cash += 10_000) {
    const game = new TestGame({ players: 4 }).giveGroup('a', 'salvador').giveGroup('b', 'belo-horizonte', 2).setCash('a', cash).place('a', 0).roll('a', 4, 6);
    if (moveOf(game, 'a', style).type === 'BUILD') return cash;
  }
  return Infinity;
}

/** Até quanto ele vai em um leilão, contra alguém que sempre cobre. */
function topBid(style: BotStyle): number {
  const game = new TestGame({ players: 3, rules: { auctionOnDecline: true } }).place('a', 0).roll('a', 5, 6).act('a', { type: 'DECLINE_PURCHASE' });
  for (let price = 10_000; price < 1_500_000; price += 5_000) {
    game.state.auction!.highestBid = { playerId: 'b', amount: price };
    if (moveOf(game, 'a', style).type !== 'BID') return price;
  }
  return Infinity;
}

describe('jeitos de jogar', () => {
  it('todo nome de bot tem o seu, e os cinco aparecem', () => {
    const styles = BOT_NAMES.map((name) => styleOfBot(name));
    expect(new Set(styles)).toEqual(new Set(Object.values(BOT_STYLES)));
    for (const { label, hint } of styles) {
      expect(label.length).toBeLessThanOrEqual(10);
      expect(hint).toMatch(/\.$/);
    }
    // No lugar de uma pessoa, ou com um nome de outra versão.
    for (const name of [null, 'Ana', 'constructor']) expect(styleOfBot(name)).toBe(BOT_STYLES.STEADY);
  });

  it('quem arrisca constrói com menos dinheiro, e quem poupa espera ter mais', () => {
    const [bold, steady, saver] = [BOT_STYLES.BOLD, BOT_STYLES.STEADY, BOT_STYLES.SAVER].map(cashToBuild);
    expect(bold).toBeLessThan(steady!);
    expect(steady).toBeLessThan(saver!);
    expect(saver).toBeLessThan(Infinity);
  });

  it('quem negocia vende por menos, e quem guarda cobra mais pela mesma peça', () => {
    const [dealer, steady, keeper] = [BOT_STYLES.DEALER, BOT_STYLES.STEADY, BOT_STYLES.KEEPER].map((style) => priceOf(style, 'santa-tereza'));
    expect(dealer).toBeLessThan(steady!);
    expect(steady).toBeLessThan(keeper!);
    expect(keeper).toBeLessThan(Infinity);
  });

  it('no leilão, quem guarda títulos vai mais longe', () => {
    expect(topBid(BOT_STYLES.KEEPER)).toBeGreaterThan(topBid(BOT_STYLES.STEADY));
  });
});

describe('nível tranquilo', () => {
  /** O que o bot "a" faz diante de um título, com a moeda caindo de um lado ou do outro. */
  const facing = (game: TestGame, coin: number, isCalm: boolean) =>
    nextBotMove(toPublicState(game.state), { int: () => coin }, { isBot: (id) => id === 'a', isCalm: () => isCalm })!.action.type;

  it('deixa passar metade das compras, e o esperto, nenhuma que compense', () => {
    const game = new TestGame({ players: 3 }).roll('a', 1, 2);
    expect(game.state.phase).toBe('WAITING_FOR_PURCHASE_DECISION');
    expect([facing(game, 0, true), facing(game, 1, true)]).toEqual(['DECLINE_PURCHASE', 'BUY']);
    expect([facing(game, 0, false), facing(game, 1, false)]).toEqual(['BUY', 'BUY']);
  });

  it('nunca deixa passar a peça que fecha um grupo dele', () => {
    const game = new TestGame({ players: 3 }).give('a', 'cidade-velha').roll('a', 1, 2);
    expect(game.state.pendingPurchase).toBe('umarizal');
    expect(facing(game, 0, true)).toBe('BUY');
  });

  it('no leilão, não disputa o que deixou passar, a não ser que lhe feche um grupo; o dos outros, sim', () => {
    const auction = (owned: string[], declinedBy: 'a' | 'b'): TestGame => {
      const game = new TestGame({ players: 3, rules: { auctionOnDecline: true } }).give('a', ...owned);
      if (declinedBy === 'b') game.roll('a', 4, 6).act('a', { type: 'END_TURN' });
      return game.roll(declinedBy, 1, 2).act(declinedBy, { type: 'DECLINE_PURCHASE' });
    };
    expect(facing(auction([], 'a'), 0, false)).toBe('BID');
    expect(facing(auction([], 'a'), 0, true)).toBe('PASS_BID');
    expect(facing(auction(['cidade-velha'], 'a'), 0, true)).toBe('BID');
    expect(facing(auction([], 'b'), 0, true)).toBe('BID');
  });

  it('quem recusou por falta de dinheiro disputa o leilão como todos', () => {
    const game = new TestGame({ players: 3, rules: { auctionOnDecline: true } }).setCash('a', 85_000).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.state.players.a!.cash).toBeLessThan(90_000);
    expect(facing(game, 0, true)).toBe('BID');
  });

  it('não recusa de propósito para arrematar mais barato de quem não tem dinheiro, como faz o esperto', () => {
    const game = new TestGame({ players: 2, rules: { auctionOnDecline: true } }).setCash('b', 20_000).roll('a', 1, 2);
    expect([facing(game, 1, false), facing(game, 1, true)]).toEqual(['DECLINE_PURCHASE', 'BUY']);
  });

  it('cobra menos pelo mesmo título, qualquer que seja o jeito de jogar dele', () => {
    for (const name of ['Saci', 'Iara', 'Curupira', 'Boitatá', 'Cuca']) {
      const priceAt = (level: 'CALM' | 'SHARP'): number => priceOf({ ...styleOfBot(name), tuning: tuningOfBot(name, level) }, 'santa-tereza');
      expect(tuningOfBot(name, 'SHARP')).toEqual(styleOfBot(name).tuning);
      expect(priceAt('CALM'), name).toBeLessThan(priceAt('SHARP'));
      // Generoso, e não bobo: de graça ele não dá.
      expect(priceAt('CALM'), name).toBeGreaterThan(50_000);
    }
  });
});
