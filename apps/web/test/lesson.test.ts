import { actingPlayerId, findInvariantViolations, getCard } from '@rota/game-engine';
import type { GameEvent, GameState } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { LESSON, RIVAL, STUDENT, lessonGame, playMove, type LessonStep } from '../src/features/lesson/script';

/** A jogada que a pessoa faria seguindo o texto. */
const answerTo = ({ expects, dice }: LessonStep) => ({
  action: expects === 'BUILD' ? ({ type: 'BUILD', propertyId: 'umarizal' } as const) : ({ type: expects } as { type: 'ROLL' }),
  ...(dice ? { dice } : {}),
});

describe('aprender jogando', () => {
  it('segue inteiro pelas regras de verdade, e passa por tudo o que promete', () => {
    let { state }: { state: GameState } = lessonGame(0);
    expect(findInvariantViolations(state)).toEqual([]);
    const seen: GameEvent[] = [];
    const play = (playerId: string, move: Parameters<typeof playMove>[2]): void => {
      const result = playMove(state, playerId, move, 0);
      expect(findInvariantViolations(result.state)).toEqual([]);
      state = result.state;
      seen.push(...result.events);
    };
    for (const step of LESSON) {
      expect([step.text, actingPlayerId(state)]).toEqual([step.text, STUDENT]);
      play(STUDENT, answerTo(step));
      for (const move of step.reply ?? []) play(RIVAL, move);
    }
    const mine = (type: GameEvent['type']): boolean => seen.some((event) => event.type === type && 'playerId' in event && event.playerId === STUDENT);
    for (const type of ['DICE_ROLLED', 'PROPERTY_BOUGHT', 'BUILT', 'CARD_DRAWN', 'JAILED', 'RELEASED'] as const) expect([type, mine(type)]).toEqual([type, true]);
    expect(state.players[STUDENT]!.stats.rentPaid).toBeGreaterThan(0);
    expect(state.players[STUDENT]).toMatchObject({ jailed: false, status: 'ACTIVE' });
    // Os textos citam lugares pelo nome: se o roteiro mudar, eles precisam mudar junto.
    expect(state.properties.umarizal!.ownerId).toBe(STUDENT);
    expect(state.properties['rio-vermelho']!.ownerId).toBe(RIVAL);
    expect(getCard('co-mandado').effect.type).toBe('GO_TO_JAIL');
  });

  it('construir na outra casa do grupo também vale', () => {
    let { state } = lessonGame(0);
    for (const step of LESSON.slice(0, 2)) state = playMove(state, STUDENT, answerTo(step), 0).state;
    expect(playMove(state, STUDENT, { action: { type: 'BUILD', propertyId: 'cidade-velha' } }, 0).state.properties['cidade-velha']!.level).toBe(1);
  });
});
