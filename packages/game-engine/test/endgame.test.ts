import { describe, expect, it } from 'vitest';
import { netWorth } from '../src';
import { TestGame } from '../src/testing';
import { CASH } from './helpers';

const MINUTE = 60_000;

describe('modo com tempo', () => {
  it('encerra só depois do prazo e classifica por patrimônio', () => {
    const game = new TestGame({ timeLimitMs: 30 * MINUTE }).give('b', 'urca');
    game.now += 30 * MINUTE - 1;
    expect(game.system({ type: 'TIME_UP' }).state.phase).toBe('WAITING_FOR_ROLL');
    game.now += 1;
    game.system({ type: 'TIME_UP' });
    expect(game.state.phase).toBe('GAME_OVER');
    expect(game.state.result).toMatchObject({ winnerId: 'b', reason: 'TIME_UP' });
  });

  it('avalia títulos, hipotecas e construções pela regra documentada', () => {
    const game = new TestGame().give('a', 'urca', 'saci').mortgaged('saci').giveGroup('a', 'belem', 2);
    const expected = CASH + 360_000 + (160_000 - 96_000) + 70_000 + 90_000 + 4 * 25_000;
    expect(netWorth(game.state, 'a')).toBe(expected);
  });

  it('desempata por dinheiro em caixa', () => {
    const game = new TestGame({ timeLimitMs: MINUTE }).give('b', 'urca').setCash('b', CASH - 360_000);
    game.now += MINUTE;
    game.system({ type: 'TIME_UP' });
    expect(game.state.result!.winnerId).toBe('a');
  });

  it('empate total favorece quem joga depois', () => {
    const game = new TestGame({ timeLimitMs: MINUTE });
    game.now += MINUTE;
    expect(game.system({ type: 'TIME_UP' }).state.result!.winnerId).toBe('b');
  });

  it('quita dívida em aberto até onde o saldo alcança', () => {
    const game = new TestGame({ timeLimitMs: MINUTE }).setCash('a', 100_000).give('a', 'urca');
    game.giveGroup('b', 'salvador', 5).roll('a', 3, 4);
    game.now += MINUTE;
    game.system({ type: 'TIME_UP' });
    expect(game.player('a').cash).toBe(0);
    expect(game.player('b').cash).toBe(CASH + 100_000);
  });

  it('o tempo pausado não conta', () => {
    const game = new TestGame({ timeLimitMs: 10 * MINUTE });
    game.now += 4 * MINUTE;
    game.system({ type: 'SET_TIMERS', clockRunning: false, auctionRunning: false });
    game.now += 60 * MINUTE;
    expect(game.system({ type: 'TIME_UP' }).state.phase).toBe('WAITING_FOR_ROLL');
    game.system({ type: 'SET_TIMERS', clockRunning: true, auctionRunning: true });
    game.now += 6 * MINUTE;
    expect(game.system({ type: 'TIME_UP' }).state.phase).toBe('GAME_OVER');
  });
});

describe('abandono', () => {
  it('devolve os bens ao banco e passa a vez', () => {
    const game = new TestGame({ players: 3 }).give('a', 'urca').mortgaged('urca').giveGroup('a', 'belem', 3);
    game.system({ type: 'ABANDON', playerId: 'a' });
    expect(game.player('a').status).toBe('ABANDONED');
    expect(game.property('urca')).toEqual({ ownerId: null, mortgaged: false, level: 0 });
    expect(game.state.bank.houses).toBe(48);
    expect(game.state.currentPlayerId).toBe('b');
  });

  it('com dívida pendente, o credor recebe o patrimônio', () => {
    const game = new TestGame({ players: 3 }).setCash('a', 50_000).give('a', 'lago-sul', 'asa-sul', 'urca');
    game.giveGroup('b', 'salvador', 5).roll('a', 3, 4).system({ type: 'ABANDON', playerId: 'a' });
    expect(game.property('urca').ownerId).toBe('b');
    expect(game.player('b').cash).toBe(CASH + 50_000);
  });

  it('do penúltimo jogador encerra a partida', () => {
    const game = new TestGame().system({ type: 'ABANDON', playerId: 'a' });
    expect(game.state.result).toMatchObject({ winnerId: 'b', reason: 'LAST_STANDING' });
  });

  it('de quem não está na vez não interrompe o turno', () => {
    const game = new TestGame({ players: 3 }).roll('a', 1, 2).system({ type: 'ABANDON', playerId: 'b' });
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_PURCHASE_DECISION', currentPlayerId: 'a' });
  });
});
