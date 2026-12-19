import { describe, expect, it } from 'vitest';
import { getTurnActions, minimumBid } from '../src';
import { TestGame } from '../src/testing';
import { CASH, expectRule } from './helpers';

const open = (): TestGame =>
  new TestGame({ players: 3, ruleset: 'leilao' }).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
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
  });

  it('recusa lance baixo, acima do saldo, contra si mesmo e de quem saiu', () => {
    const game = bid(open(), 'b', 50_000);
    expectRule('INVALID_BID', () => bid(game, 'c', 59_999));
    expectRule('INVALID_BID', () => bid(game, 'b', 70_000));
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
    const game = new TestGame({ ruleset: 'leilao' }).roll('a', 2, 2).act('a', { type: 'DECLINE_PURCHASE' });
    game.act('a', { type: 'PASS_BID' }).act('b', { type: 'PASS_BID' });
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: 'a' });
  });

  it('abandono do dono do maior lance recomeça a disputa', () => {
    const game = bid(open(), 'b', 50_000).system({ type: 'ABANDON', playerId: 'b' });
    expect(game.state.auction).toMatchObject({ highestBid: null, activeBidders: ['a', 'c'] });
  });
});
