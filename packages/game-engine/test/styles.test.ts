import { BOT_NAMES } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { nextBotMove, styleOfBot, toPublicState, type BotStyle } from '../src';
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
