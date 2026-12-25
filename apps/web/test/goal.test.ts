import { DEFAULT_SETTINGS, toPublicState } from '@rota/game-engine';
import { TestGame } from '@rota/game-engine/testing';
import { describe, expect, it } from 'vitest';
import { goalNews, goalProgress, playersAtGoal } from '../src/features/goal/goal';
import { settingsSummary } from '../src/features/lobby/settingsText';

const GOAL = 3_000_000;
const table = (): TestGame => new TestGame({ players: 3, worthGoal: GOAL }).setCash('a', GOAL).setCash('b', GOAL - 1);

describe('meta de patrimônio na tela', () => {
  it('só mostra 100% a quem chegou, e nada a quem saiu', () => {
    const { state } = table().system({ type: 'ABANDON', playerId: 'c' });
    expect(['a', 'b', 'c'].map((id) => goalProgress(toPublicState(state), id))).toEqual([100, 99, null]);
    expect(goalProgress(toPublicState(new TestGame().state), 'a')).toBeNull();
    const over = table().system({ type: 'ABANDON', playerId: 'c' }).system({ type: 'ABANDON', playerId: 'b' });
    expect(goalProgress(toPublicState(over.state), 'a')).toBeNull();
  });

  it('avisa quem chega e quem sai da meta, com outras palavras para a própria pessoa', () => {
    const game = toPublicState(table().state);
    expect(playersAtGoal(game)).toEqual(['a']);
    expect(goalNews([], game, 'a')).toEqual([expect.stringMatching(/^Você chegou à meta de CR\$\s3\.000\.000! Vence se/)]);
    expect(goalNews([], game, 'b')).toEqual([expect.stringMatching(/^A chegou à meta! Vence se/)]);
    expect(goalNews(['a'], game, 'b')).toEqual([]);
    expect(goalNews(['a', 'b'], game, 'c')).toEqual(['B não está mais na meta.']);
  });

  it('quem vai entrar lê como a partida acaba', () => {
    const ending = (change: Partial<typeof DEFAULT_SETTINGS>): string => settingsSummary({ ...DEFAULT_SETTINGS, ...change }).split(' · ').at(-1)!.replace(/\s/g, ' ');
    expect(ending({})).toBe('até restar um');
    expect(ending({ goalPercent: 200 })).toBe('meta de CR$ 3.000.000');
    expect(ending({ goalPercent: 150, timeLimitMinutes: 60 })).toBe('1 h ou meta de CR$ 2.250.000');
  });
});
