import { describe, expect, it } from 'vitest';
import { contenders, getTurnActions, minimumBid, timeLeft } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

const open = (): TestGame =>
  new TestGame({ players: 3, rules: { auctionOnDecline: true } }).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
const bid = (game: TestGame, id: string, amount: number): TestGame => game.act(id, { type: 'BID', amount });

describe('leilão', () => {
  it('abre para todos, inclusive quem recusou', () => {
    const game = open();
    expect(game.state.phase).toBe('AUCTION');
    expect(game.state.auction!.activeBidders).toEqual(['a', 'b', 'c']);
    expect(minimumBid(game.state)).toBe(10_000);
  });

  it('vende ao maior lance quando os demais desistem', () => {
    const game = open();
    bid(bid(game, 'b', 10_000), 'c', 60_000);
    game.act('a', { type: 'PASS_BID' }).act('b', { type: 'PASS_BID' });
    expect(game.property('umarizal').ownerId).toBe('c');
    expect(game.player('c').cash).toBe(CASH - 60_000);
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', currentPlayerId: 'a' });
    // Quem olhava o relógio fica sabendo por que ele não chegou ao fim.
    expect(game.lastEvents).toContainEqual(expect.objectContaining({ type: 'AUCTION_WON', isEarly: true }));
  });

  it('recusa lance baixo, acima do saldo, contra si mesmo e de quem saiu', () => {
    const game = bid(open(), 'b', 50_000);
    expectRule('INVALID_BID', () => bid(game, 'c', 59_999));
    expectRule('INVALID_BID', () => bid(game, 'b', 70_000));
    // A rede não deixa passar, mas a regra não conta com isso: um lance assim levaria o título sem pagar.
    for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, 70_000.5]) expectRule('INVALID_BID', () => bid(game, 'c', amount));
    expectRule('INVALID_BID', () => game.act('b', { type: 'PASS_BID' }));
    expectRule('INSUFFICIENT_FUNDS', () => bid(game, 'c', CASH + 1));
    game.act('c', { type: 'PASS_BID' });
    expectRule('INVALID_BID', () => bid(game, 'c', 80_000));
  });

  it('encerra por tempo, estendido a cada lance', () => {
    const game = open();
    game.now += 15_000;
    bid(game, 'b', 10_000);
    game.now += 9_999;
    expect(game.system({ type: 'AUCTION_TIMEOUT' }).state.phase).toBe('AUCTION');
    game.now += 1;
    game.system({ type: 'AUCTION_TIMEOUT' });
    expect(game.property('umarizal').ownerId).toBe('b');
    expect(game.lastEvents).toContainEqual(expect.objectContaining({ type: 'AUCTION_WON', isEarly: false }));
  });

  it('sem lances, o título continua livre', () => {
    const game = open();
    game.now += 20_000;
    game.system({ type: 'AUCTION_TIMEOUT' });
    expect(game.property('umarizal').ownerId).toBeNull();
    expect(game.has('AUCTION_UNSOLD')).toBe(true);
  });

  it('não corre enquanto estiver pausado', () => {
    const game = open().system({ type: 'SET_TIMERS', clockRunning: false, auctionRunning: false });
    game.now += 3_600_000;
    expect(game.system({ type: 'AUCTION_TIMEOUT' }).state.phase).toBe('AUCTION');
  });

  it('bloqueia negociação e gestão durante a disputa', () => {
    const game = open();
    expect(getTurnActions(game.state, 'a').trade.allowed).toBe(false);
    expectRule('WRONG_PHASE', () => game.act('a', { type: 'END_TURN' }));
  });

  it('preserva a jogada extra de uma dupla', () => {
    const game = new TestGame({ rules: { auctionOnDecline: true } }).roll('a', 2, 2).act('a', { type: 'DECLINE_PURCHASE' });
    game.act('a', { type: 'PASS_BID' }).act('b', { type: 'PASS_BID' });
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: 'a' });
  });

  it('a partir do décimo primeiro lance, cada um garante só 5 segundos', () => {
    const game = open();
    for (let i = 1; i <= 10; i++) {
      game.now += 9_000;
      bid(game, i % 2 ? 'b' : 'c', i * 10_000);
    }
    expect(timeLeft(game.state.auction!.timer, game.now)).toBe(10_000);
    game.now += 9_000;
    bid(game, 'b', 110_000);
    expect(timeLeft(game.state.auction!.timer, game.now)).toBe(5_000);
    // Um lance rápido não encurta o que ainda resta.
    game.now += 1_000;
    bid(game, 'c', 120_000);
    expect(timeLeft(game.state.auction!.timer, game.now)).toBe(5_000);
  });

  it('não espera por quem não tem saldo para o próximo lance', () => {
    const game = open().setCash('a', 40_000).setCash('c', 90_000);
    bid(game, 'b', 40_000);
    expect(contenders(game.state)).toEqual(['b', 'c']);
    expect(game.state.phase).toBe('AUCTION');
    bid(game, 'c', 90_000);
    // "b" tem saldo e ainda pode cobrir; "a" ficou para trás sem precisar clicar em nada.
    expect(contenders(game.state)).toEqual(['b', 'c']);
    bid(game, 'b', 100_000);
    expect(game.state.auction).toBeNull();
    expect(game.property('umarizal').ownerId).toBe('b');
  });

  it('se ninguém tem saldo para o lance inicial, o leilão nem abre', () => {
    const game = new TestGame({ players: 2, rules: { auctionOnDecline: true } }).setCash('a', 9_999).setCash('b', 0).roll('a', 1, 2);
    game.act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.has('AUCTION_UNSOLD')).toBe(true);
    expect(game.state).toMatchObject({ phase: 'PROPERTY_MANAGEMENT', auction: null });
  });

  it('se só uma pessoa tem saldo, ela ainda decide', () => {
    const game = new TestGame({ players: 2, rules: { auctionOnDecline: true } }).setCash('a', 0).roll('a', 1, 2);
    game.act('a', { type: 'DECLINE_PURCHASE' });
    expect(game.state.phase).toBe('AUCTION');
    expect(bid(game, 'b', 10_000).property('umarizal').ownerId).toBe('b');
  });

  it('quando a disputa recomeça, quem tinha ficado para trás volta', () => {
    const game = open().setCash('a', 40_000);
    bid(game, 'b', 60_000);
    expect(contenders(game.state)).toEqual(['b', 'c']);
    game.system({ type: 'ABANDON', playerId: 'b' });
    expect(contenders(game.state)).toEqual(['a', 'c']);
    expect(game.state.auction).toMatchObject({ bids: 0, highestBid: null });
  });

  it('abandono do dono do maior lance recomeça a disputa', () => {
    const game = bid(open(), 'b', 50_000).system({ type: 'ABANDON', playerId: 'b' });
    expect(game.state.auction).toMatchObject({ highestBid: null, activeBidders: ['a', 'c'] });
  });
});
