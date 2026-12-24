import type { PlayerId } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { getTurnActions, netWorth, nextBotMove } from '../src';
import { TestGame, seededRng } from '../src/testing';
import { CASH } from './helpers';

const propose = (game: TestGame, id: PlayerId): TestGame => game.act(id, { type: 'PROPOSE_END' });
const answer = (game: TestGame, id: PlayerId, agrees: boolean): TestGame =>
  game.act(id, { type: 'ANSWER_END', proposalId: game.state.ending?.id ?? 'e0', agrees });
/** Passa a vez sem cair em nada que precise de decisão: cada um para na detenção, só de visita. */
const passTurn = (game: TestGame): TestGame => {
  const id = game.state.currentPlayerId;
  return game.place(id, 0).roll(id, 4, 6).act(id, { type: 'END_TURN' });
};

describe('encerrar por acordo', () => {
  it('com todos de acordo, para na hora e vence quem tem mais patrimônio', () => {
    const game = new TestGame({ players: 3 }).give('b', 'urca');
    propose(game, 'c');
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', ending: { votes: ['c'] } });
    answer(game, 'a', true);
    expect(game.state.phase).toBe('WAITING_FOR_ROLL');
    answer(game, 'b', true);
    expect(game.state).toMatchObject({ phase: 'GAME_OVER', ending: null, result: { winnerId: 'b', reason: 'AGREEMENT' } });
    expect(game.lastEvents.map(({ type }) => type)).toEqual(['END_ANSWERED', 'GAME_OVER']);
    expect(() => propose(game, 'a')).toThrow('A partida terminou.');
  });

  it('basta uma pessoa querer continuar, e insistir precisa esperar uma volta completa', () => {
    const game = new TestGame({ players: 3 });
    propose(game, 'a');
    answer(game, 'b', true);
    answer(game, 'c', false);
    expect(game.state).toMatchObject({ phase: 'WAITING_FOR_ROLL', ending: null, endRefusedTurn: 1 });
    expect(() => propose(game, 'b')).toThrow('A mesa acabou de decidir continuar. Dá para propor de novo daqui a 3 turnos.');
    passTurn(passTurn(game));
    expect(getTurnActions(game.state, 'a').proposeEnd.reason).toContain('no próximo turno');
    passTurn(game);
    expect(getTurnActions(game.state, 'a').proposeEnd.allowed).toBe(true);
    propose(game, 'a');
    expect(game.state.ending!.votes).toEqual(['a']);
  });

  it('quem propôs pode retirar, e um clique atrasado não vale para a proposta seguinte', () => {
    const game = new TestGame();
    propose(game, 'a');
    const { id } = game.state.ending!;
    answer(game, 'a', false);
    passTurn(passTurn(game));
    propose(game, 'a');
    expect(() => game.act('b', { type: 'ANSWER_END', proposalId: id, agrees: true })).toThrow('Essa proposta de encerrar não vale mais.');
    expect(game.state.phase).not.toBe('GAME_OVER');
  });

  it('recusa o que não faz sentido', () => {
    const game = new TestGame({ players: 3 });
    expect(() => answer(game, 'a', true)).toThrow('não vale mais');
    propose(game, 'a');
    expect(() => propose(game, 'b')).toThrow('Já há uma proposta');
    expect(() => answer(game, 'a', true)).toThrow('Você já concordou');
    game.system({ type: 'ABANDON', playerId: 'c' });
    expect(() => answer(game, 'c', false)).toThrow('Você não está mais na partida.');
    expect(getTurnActions(game.state, 'c')).toMatchObject({ proposeEnd: { allowed: false }, agreeToEnd: { allowed: false } });
  });

  it('quem sai não decide: a proposta dele cai, e se só faltava ele, a mesa encerra', () => {
    const alone = propose(new TestGame({ players: 3 }), 'c').system({ type: 'ABANDON', playerId: 'c' });
    expect(alone.state).toMatchObject({ ending: null, endRefusedTurn: null, phase: 'WAITING_FOR_ROLL' });

    const missing = propose(new TestGame({ players: 3 }).give('a', 'urca'), 'a');
    answer(missing, 'b', true).system({ type: 'ABANDON', playerId: 'c' });
    expect(missing.state.result).toMatchObject({ winnerId: 'a', reason: 'AGREEMENT' });
  });

  it('com uma pessoa só de pé, ela vence por isso, e não por acordo', () => {
    const game = propose(new TestGame(), 'a').system({ type: 'ABANDON', playerId: 'b' });
    expect(game.state.result).toMatchObject({ winnerId: 'a', reason: 'LAST_STANDING' });
  });

  it('no meio de um leilão o maior lance não vale, como no fim do tempo', () => {
    const game = new TestGame({ rules: { auctionOnDecline: true } }).roll('a', 1, 2).act('a', { type: 'DECLINE_PURCHASE' });
    game.act('b', { type: 'BID', amount: 50_000 });
    answer(propose(game, 'a'), 'b', true);
    expect(game.state).toMatchObject({ phase: 'GAME_OVER', auction: null, properties: { umarizal: { ownerId: null } } });
    expect(game.player('b').cash).toBe(CASH);
  });

  it('dever e propor o fim não livra ninguém: a dívida é quitada antes da contagem', () => {
    const game = new TestGame({ players: 3 }).setCash('a', 100_000).setCash('b', 300_000);
    game.give('a', 'lago-sul', 'asa-sul', 'urca', 'vila-madalena', 'batel').giveGroup('b', 'salvador', 5).roll('a', 3, 4);
    expect(game.state.phase).toBe('DEBT_RESOLUTION');
    propose(game, 'a');
    answer(answer(game, 'b', true), 'c', true);
    expect(game.player('b').cash).toBe(800_000);
    expect(game.state.result!.standings.map(({ playerId, netWorth: worth }) => [playerId, worth])).toEqual(
      expect.arrayContaining(['a', 'b', 'c'].map((id) => [id, netWorth(game.state, id)])),
    );
  });

  it('a proposta não mexe no prazo de quem decide nem no passo da jogada', () => {
    const game = new TestGame({ timeLimitMs: 600_000 });
    game.system({ type: 'SET_TIMERS', clockRunning: true, auctionRunning: true });
    const { turnTimer, step } = game.state;
    game.now += 5_000;
    answer(propose(game, 'a'), 'b', false);
    expect(game.state).toMatchObject({ turnTimer, step });
  });

  it('bots não propõem e só concordam depois de todas as pessoas, um de cada vez', () => {
    const rng = seededRng(1);
    const isBot = (id: PlayerId): boolean => id === 'c' || id === 'd';
    const game = new TestGame({ players: 4 });
    propose(game, 'a');
    // Falta a Bia: o bot não se adianta, e como a vez é de gente, ele só espera.
    expect(nextBotMove(game.state, rng, { isBot })).toBeNull();
    answer(game, 'b', true);
    for (const id of ['c', 'd']) {
      const move = nextBotMove(game.state, rng, { isBot })!;
      expect(move).toEqual({ playerId: id, action: { type: 'ANSWER_END', proposalId: game.state.ending!.id, agrees: true } });
      game.act(move.playerId, move.action);
    }
    expect(game.state.result).toMatchObject({ reason: 'AGREEMENT' });
  });
});
