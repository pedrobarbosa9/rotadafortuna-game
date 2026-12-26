import { createGame, createRuleset, DEFAULT_SETTINGS } from '@rota/game-engine';
import type { GameEvent, GameEventBody, GameView } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { SOUNDS, soundAfter, soundOf } from '../src/services/sound';

const players = [
  { id: 'a', name: 'Ana', color: 'coral' as never, pawn: 'jangada' as never },
  { id: 'b', name: 'Bia', color: 'azul' as never, pawn: 'jangada' as never },
];
const { state } = createGame(
  { id: 'g', ruleset: createRuleset(DEFAULT_SETTINGS.rules), timeLimitMs: null, worthGoal: null, players },
  { rng: { int: () => 0 }, now: 0 },
);
const view = state as unknown as GameView;
const me = state.currentPlayerId;
const other = me === 'a' ? 'b' : 'a';
const debt = { debtorId: me } as GameView['debts'][number];

describe('o que soa', () => {
  it('só a minha vez, e uma vez só', () => {
    expect(soundAfter({ ...view, currentPlayerId: other }, view, me)).toBe('vez');
    expect(soundAfter(null, view, me)).toBe('vez');
    expect(soundAfter(view, { ...view, version: 9 }, me)).toBeNull();
    expect(soundAfter({ ...view, currentPlayerId: other }, view, other)).toBeNull();
  });

  it('leilão para todos ao começar; dívida só para quem deve', () => {
    const auction = { ...view, phase: 'AUCTION', auction: {} as GameView['auction'] } as GameView;
    expect(soundAfter(view, auction, other)).toBe('leilao');
    expect(soundAfter(auction, { ...auction, version: 9 }, other)).toBeNull();
    const owing = { ...view, phase: 'DEBT_RESOLUTION', debts: [debt] } as GameView;
    expect(soundAfter(view, owing, me)).toBe('divida');
    expect(soundAfter(view, owing, other)).toBeNull();
  });

  it('o dinheiro soa só para quem o recebe ou perde; o resto, para a mesa toda', () => {
    const of = (body: GameEventBody, id: string) => soundOf({ ...body, seq: 1, at: 0 } as GameEvent, id);
    const rent: GameEventBody = { type: 'MONEY', from: 'a', to: 'b', amount: 10_000, reason: 'RENT', propertyId: 'urca' };
    expect([of(rent, 'a'), of(rent, 'b'), of(rent, 'c')]).toEqual(['paga', 'recebe', null]);
    // A compra já tem o som dela: o dinheiro que sai junto não soa por cima.
    expect(of({ type: 'MONEY', from: 'a', to: 'BANK', amount: 10_000, reason: 'PURCHASE', propertyId: 'urca' }, 'a')).toBeNull();
    expect(of({ type: 'PROPERTY_BOUGHT', playerId: 'a', propertyId: 'urca', price: 10_000 }, 'c')).toBe('compra');
    const over = { type: 'GAME_OVER', result: { winnerId: 'a', reason: 'AGREEMENT', standings: [] } } as GameEventBody;
    expect([of(over, 'a'), of(over, 'b')]).toEqual(['vitoria', 'fim']);
    expect(of({ type: 'TURN_STARTED', playerId: 'a', turn: 2 }, 'a')).toBeNull();
    expect(new Set(SOUNDS).size).toBe(SOUNDS.length);
  });
});
