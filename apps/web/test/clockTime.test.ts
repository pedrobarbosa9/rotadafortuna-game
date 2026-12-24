import { TestGame } from '@rota/game-engine/testing';
import { describe, expect, it } from 'vitest';
import { deadlineText, matchEndText } from '../src/features/stage/deadline';
import { clockText, warningBetween } from '../src/features/table/clockTime';

const MINUTE = 60_000;

describe('relógio da partida', () => {
  it('escreve horas só quando há, e arredonda para cima: 0:00 é o fim', () => {
    expect([120 * MINUTE, 65 * MINUTE + 9_000, 12 * MINUTE + 34_000, 6_001, 1, 0].map(clockText)).toEqual(['2:00:00', '1:05:09', '12:34', '0:07', '0:01', '0:00']);
  });

  it('avisa ao passar de 5 minutos e de 1 minuto, uma vez cada', () => {
    const heard: number[] = [];
    for (let left = 6 * MINUTE; left > 0; left -= 1_000) {
      const minutes = warningBetween(left + 1_000, left);
      if (minutes !== null) heard.push(minutes);
    }
    expect(heard).toEqual([5, 1]);
  });

  it('não avisa quem acabou de abrir a página, quem dormiu além da marca nem a revanche', () => {
    expect(warningBetween(null, 4 * MINUTE)).toBeNull();
    expect(warningBetween(10 * MINUTE, 3 * MINUTE)).toBeNull();
    expect(warningBetween(0, 30 * MINUTE)).toBeNull();
    expect(warningBetween(5 * MINUTE + 1, null)).toBeNull();
  });
});

describe('o que está para acontecer sozinho', () => {
  /** Vez da "a", com tanto tempo de partida e o prazo da decisão ainda cheio (90 s). */
  const table = (clockMs: number): TestGame => new TestGame({ players: 3, timeLimitMs: clockMs });

  it('longe do fim e do prazo, nada', () => {
    const game = table(30 * MINUTE);
    expect(matchEndText(game.state, game.now)).toBeNull();
    expect(deadlineText(game.state, 'a', game.now, null)).toBeNull();
    expect(deadlineText(game.state, 'a', game.now, game.now + 5 * MINUTE)).toBeNull();
  });

  it('no último minuto conta o fim da partida, e se cala depois dele', () => {
    const game = table(MINUTE + 1_000);
    expect(matchEndText(game.state, game.now)).toBeNull();
    expect(matchEndText(game.state, game.now + 18_500)).toBe('A partida acaba em 43 s.');
    game.now += MINUTE + 1_000;
    game.system({ type: 'TIME_UP' });
    expect(game.state.phase).toBe('GAME_OVER');
    expect(matchEndText(game.state, game.now)).toBeNull();
  });

  it('conta o prazo do turno para quem decide e para quem espera, mas não se a partida acabar antes', () => {
    const game = table(100_000);
    // Faltam 45 s de partida e 35 s de prazo; dez segundos depois, 35 e 25.
    expect(deadlineText(game.state, 'a', game.now + 55_000, null)).toBeNull();
    expect(deadlineText(game.state, 'a', game.now + 65_000, null)).toBe('Decida em 25 s, ou o jogo conclui o seu turno.');
    expect(deadlineText(game.state, 'b', game.now + 65_000, null)).toBe('O jogo conclui o turno de A em 25 s.');
    const last = table(80_000);
    expect(deadlineText(last.state, 'a', last.now + 65_000, null)).toBeNull();
    expect(matchEndText(last.state, last.now + 65_000)).toBe('A partida acaba em 15 s.');
  });

  it('sem relógio, avisa quem está parado antes de a mesa poder seguir, e só essa pessoa', () => {
    const game = new TestGame({ players: 3 });
    expect(deadlineText(game.state, 'a', game.now, game.now + 40_000)).toBe('Faça uma jogada: em 40 s a mesa poderá seguir sem você.');
    expect(deadlineText(game.state, 'a', game.now, game.now)).toMatch(/^A mesa já pode seguir sem você/);
    expect(deadlineText(game.state, 'b', game.now, game.now)).toBeNull();
  });
});
