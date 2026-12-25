import { applyAction, applySystemAction, createGame } from '@rota/game-engine';
import { chooseBotMove, chooseRandomMove, rulesetWith, seededRng } from '@rota/game-engine/testing';
import { PAWNS, PLAYER_COLORS, type GameEvent, type GameEventType } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { describeEvent, type EventScene } from '../src/features/history/describeEvent';

const NAMES = ['Ana', 'Bia', 'Caio', 'Duda'];

/** Joga partidas variadas e devolve tudo o que aconteceu nelas. */
function playedEvents(): { events: GameEvent[]; scene: EventScene } {
  const events: GameEvent[] = [];
  let scene: EventScene | null = null;
  for (let seed = 1; seed <= 30; seed++) {
    const rng = seededRng(seed);
    const created = createGame(
      {
        id: 'historico',
        ruleset: rulesetWith({ auctionOnDecline: seed % 2 === 1 }),
        timeLimitMs: null,
        worthGoal: null,
        players: NAMES.map((name, i) => ({ id: name, name, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! })),
      },
      { rng, now: 0 },
    );
    let { state } = created;
    events.push(...created.events);
    const choose = seed % 3 ? chooseRandomMove : chooseBotMove;
    for (let move = 0; move < 900 && state.phase !== 'GAME_OVER'; move++) {
      const { playerId, action } = choose(state, rng);
      const result =
        move === 700
          ? applySystemAction(state, { type: 'ABANDON', playerId }, { rng, now: move })
          : applyAction(state, playerId, action, { rng, now: move });
      state = result.state;
      events.push(...result.events);
    }
    scene = state;
  }
  return { events, scene: scene! };
}

describe('frases do histórico', () => {
  const { events, scene } = playedEvents();

  it('descrevem todo tipo de evento com texto completo', () => {
    const described = new Set<GameEventType>();
    for (const event of events) {
      const line = describeEvent(event, scene);
      if (!line) continue;
      described.add(event.type);
      expect(line.text).toMatch(/^[\p{Lu}\d].*[.!]$/u);
      expect(line.text).not.toMatch(/undefined|null|NaN|Alguém/);
    }
    const silent = [...new Set(events.map((event) => event.type))].filter((type) => !described.has(type));
    expect(silent).toEqual(['PLAYER_MOVED']);
  });

  it('cobrem os eventos importantes do jogo', () => {
    const types = new Set(events.map((event) => event.type));
    const expected: GameEventType[] = [
      'PROPERTY_BOUGHT',
      'CARD_DRAWN',
      'JAILED',
      'RELEASED',
      'BUILT',
      'BUILDING_SOLD',
      'MORTGAGED',
      'REDEEMED',
      'AUCTION_WON',
      'TRADE_ACCEPTED',
      'DEBT_PENDING',
      'PLAYER_ELIMINATED',
    ];
    for (const type of expected) expect(types).toContain(type);
  });

  it('um evento que esta página ainda não conhece não aparece, e não quebra nada', () => {
    const { events, scene } = playedEvents();
    expect(describeEvent({ ...events[0]!, type: 'FESTA' } as never, scene)).toBeNull();
  });
});
