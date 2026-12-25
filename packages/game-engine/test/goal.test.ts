import { describe, expect, it } from 'vitest';
import { CLASSIC, netWorth, worthGoalOf } from '../src';
import { TestGame } from '../src/testing';
import { CASH } from './helpers';

const GOAL = 2 * CASH;
/** Turno sem nada que mexa em dinheiro: da saída, 7 casas adiante há um título livre, que a pessoa recusa. */
const quietTurn = (game: TestGame, id: string): TestGame =>
  game.place(id, 0).roll(id, 3, 4).act(id, { type: 'DECLINE_PURCHASE' }).act(id, { type: 'END_TURN' });

describe('meta de patrimônio', () => {
  it('chegar lá na própria vez ainda não vence: é preciso começar a próxima com ela', () => {
    const game = new TestGame({ players: 3, worthGoal: GOAL }).setCash('a', GOAL);
    quietTurn(game, 'a');
    quietTurn(game, 'b');
    expect(game.state.phase).toBe('WAITING_FOR_ROLL');
    quietTurn(game, 'c');
    expect(game.state).toMatchObject({ phase: 'GAME_OVER', currentPlayerId: 'a', result: { winnerId: 'a', reason: 'GOAL' } });
    expect(game.lastEvents.map(({ type }) => type)).toEqual(['TURN_STARTED', 'GAME_OVER']);
  });

  it('a conta é a do patrimônio, e um real a menos não basta', () => {
    const start = (missing: number): TestGame => {
      const game = new TestGame({ worthGoal: GOAL }).giveGroup('b', 'belem', 2).give('b', 'urca').mortgaged('urca');
      const { cash } = game.player('b');
      return game.setCash('b', cash + GOAL - netWorth(game.state, 'b') - missing);
    };
    expect(quietTurn(start(1), 'a').state.phase).toBe('WAITING_FOR_ROLL');
    const reached = quietTurn(start(0), 'a').state;
    expect(reached.result).toMatchObject({ winnerId: 'b', reason: 'GOAL' });
    expect(reached.result!.standings[0]!.netWorth).toBe(GOAL);
  });

  it('entre uma vez e outra a mesa pode derrubar quem estava na meta', () => {
    const game = new TestGame({ worthGoal: GOAL }).give('b', 'urca').setCash('b', GOAL - 360_000);
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: { cash: 1, propertyIds: [], cardIds: [] }, request: { cash: 0, propertyIds: ['urca'], cardIds: [] }, acknowledgeMortgages: false });
    game.act('b', { type: 'ACCEPT_TRADE', tradeId: game.state.trades[0]!.id, acknowledgeMortgages: false });
    expect(quietTurn(game, 'a').state).toMatchObject({ phase: 'WAITING_FOR_ROLL', currentPlayerId: 'b' });
  });

  it('vence quem chegou primeiro, mesmo que outra pessoa já tenha mais', () => {
    const game = new TestGame({ players: 3, worthGoal: GOAL }).setCash('b', GOAL).setCash('c', GOAL + 500_000);
    const { result } = quietTurn(game, 'a').state;
    expect(result!.winnerId).toBe('b');
    expect(result!.standings.map(({ playerId, place }) => [playerId, place])).toEqual([['b', 1], ['c', 2], ['a', 3]]);
  });

  it('vale também quando a vez passa porque alguém saiu', () => {
    const game = new TestGame({ players: 3, worthGoal: GOAL }).setCash('b', GOAL);
    expect(game.system({ type: 'ABANDON', playerId: 'a' }).state.result).toMatchObject({ winnerId: 'b', reason: 'GOAL' });
  });

  it('se só uma pessoa sobrou, ela venceu por isso, e não pela meta', () => {
    const game = new TestGame({ worthGoal: GOAL }).setCash('b', GOAL);
    expect(game.system({ type: 'ABANDON', playerId: 'a' }).state.result!.reason).toBe('LAST_STANDING');
  });

  it('com relógio, acaba no que vier antes', () => {
    const start = (): TestGame => new TestGame({ worthGoal: GOAL, timeLimitMs: 600_000 }).setCash('b', GOAL);
    expect(quietTurn(start(), 'a').state.result!.reason).toBe('GOAL');
    const late = start();
    late.now += 600_000;
    expect(late.system({ type: 'TIME_UP' }).state.result).toMatchObject({ winnerId: 'b', reason: 'TIME_UP' });
  });

  it('sem meta, nenhuma fortuna encerra a partida', () => {
    const game = new TestGame().setCash('b', 10 * GOAL);
    expect(quietTurn(game, 'a').state.phase).toBe('WAITING_FOR_ROLL');
  });

  it('acompanha o dinheiro inicial da mesa', () => {
    const rules = { ...CLASSIC.rules, startingCash: 1_050_000 };
    expect(worthGoalOf({ goalPercent: 150, rules })).toBe(1_575_000);
    expect(worthGoalOf({ goalPercent: null, rules })).toBeNull();
  });
});
