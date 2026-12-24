import { TestGame } from '@rota/game-engine/testing';
import { expect, it } from 'vitest';
import { turnQueueText } from '../src/features/stage/turnQueue';

it('conta os turnos até a vez de cada um, pulando quem saiu', () => {
  const game = new TestGame({ players: 4 });
  expect(turnQueueText(game.state, 'b')).toBe('A próxima vez é sua.');
  expect(turnQueueText(game.state, 'c')).toBe('Sua vez chega em 2 turnos.');
  expect(turnQueueText(game.state, 'd')).toBe('Sua vez chega em 3 turnos.');
  game.system({ type: 'ABANDON', playerId: 'b' });
  expect(turnQueueText(game.state, 'c')).toBe('A próxima vez é sua.');
  expect(turnQueueText(game.state, 'b')).toBeNull();
  // A contagem dá a volta na mesa.
  game.system({ type: 'ABANDON', playerId: 'a' });
  expect(game.state.currentPlayerId).toBe('c');
  expect(turnQueueText(game.state, 'd')).toBe('A próxima vez é sua.');
});

it('na própria vez, esperar a dívida de outra pessoa não tira a vez', () => {
  const game = new TestGame({ players: 3 });
  game.setCash('b', 0).give('b', 'saci').stackCard('op-bolao').place('a', 15).roll('a', 1, 2);
  expect(game.state.phase).toBe('DEBT_RESOLUTION');
  expect(turnQueueText(game.state, 'a')).toBe('Depois disso, a vez volta para você.');
});
