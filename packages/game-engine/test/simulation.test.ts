import { PAWNS, PLAYER_COLORS, type GameState, type TableRules } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import {
  CLASSIC,
  applyAction,
  applySystemAction,
  createGame,
  createRuleset,
  findInvariantViolations,
  toPublicState,
  type Rng,
} from '../src';
import { chooseBotMove, chooseRandomMove, seededRng, type BotMove } from '../src/testing';

const WITH_AUCTION: TableRules = { ...CLASSIC.rules, auctionOnDecline: true };

function newGame(seed: number, players: number, rules: TableRules): { state: GameState; rng: Rng } {
  const rng = seededRng(seed);
  const { state } = createGame(
    {
      id: `sim-${seed}`,
      ruleset: createRuleset(rules),
      timeLimitMs: null,
      worthGoal: null,
      players: Array.from({ length: players }, (_, i) => ({
        id: `p${i}`,
        name: `P${i}`,
        color: PLAYER_COLORS[i]!,
        pawn: PAWNS[i]!,
      })),
    },
    { rng, now: 0 },
  );
  return { state, rng };
}

/** Só chama o expect quando há problema: são centenas de milhares de jogadas. */
function assertIntact(state: GameState, context: string): void {
  const problems = findInvariantViolations(state);
  if (problems.length > 0) expect.fail(`${context}: ${problems.join('; ')}`);
}

interface PlayOptions {
  seed: number;
  players: number;
  rules: TableRules;
  choose: (state: GameState, rng: Rng) => BotMove;
  maxMoves: number;
}

function play({ seed, players, rules, choose, maxMoves }: PlayOptions): GameState {
  const game = newGame(seed, players, rules);
  let { state } = game;
  for (let move = 1; move <= maxMoves && state.phase !== 'GAME_OVER'; move++) {
    const { playerId, action } = choose(state, game.rng);
    const result = applyAction(state, playerId, action, { rng: game.rng, now: move });
    const sequences = result.events.map((event) => event.seq);
    expect(sequences).toEqual(sequences.map((_, i) => state.eventSeq + 1 + i));
    state = result.state;
    assertIntact(state, `semente ${seed}, jogada ${move}, ${action.type}`);
  }
  return state;
}

describe('partidas simuladas', () => {
  it.each([2, 3, 4, 5, 6])('com %i jogadores chegam a um vencedor sem quebrar invariantes', (players) => {
    const states = Array.from({ length: 12 }, (_, i) =>
      play({ seed: i * 100 + players, players, rules: CLASSIC.rules, choose: chooseBotMove, maxMoves: 8_000 }),
    );
    const finished = states.filter((state) => state.phase === 'GAME_OVER');
    expect(finished.length).toBeGreaterThanOrEqual(10);
    for (const state of finished) {
      expect(Object.values(state.players).filter((player) => player.status === 'ACTIVE')).toHaveLength(1);
      expect(state.result!.standings).toHaveLength(players);
    }
  });

  it('com leilão também chegam ao fim', () => {
    const states = [1, 2, 3, 4, 5, 6].map((seed) =>
      play({ seed, players: 4, rules: WITH_AUCTION, choose: chooseBotMove, maxMoves: 12_000 }),
    );
    expect(states.filter((state) => state.phase === 'GAME_OVER').length).toBeGreaterThanOrEqual(5);
  });

  it('resistem a 60 partidas de jogadas aleatórias', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rules = seed % 2 ? WITH_AUCTION : CLASSIC.rules;
      play({ seed, players: 2 + (seed % 5), rules, choose: chooseRandomMove, maxMoves: 1_500 });
    }
  });

  it('resistem a abandonos em qualquer fase', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { state: initial, rng } = newGame(seed, 4, seed % 2 ? WITH_AUCTION : CLASSIC.rules);
      let state = initial;
      for (let move = 1; move <= 400 && state.phase !== 'GAME_OVER'; move++) {
        const context = { rng, now: move };
        if (rng.int(120) === 0) {
          state = applySystemAction(state, { type: 'ABANDON', playerId: state.order[rng.int(4)]! }, context).state;
        } else {
          const { playerId, action } = chooseRandomMove(state, rng);
          state = applyAction(state, playerId, action, context).state;
        }
        assertIntact(state, `semente ${seed}, jogada ${move}`);
      }
    }
  });
});

describe('visão pública', () => {
  it('não revela a ordem dos baralhos', () => {
    const { state } = newGame(7, 3, CLASSIC.rules);
    const view = toPublicState(state);
    expect(view.decks).toEqual({
      OPORTUNIDADE: { draw: 16, discard: 0 },
      CONTRATEMPO: { draw: 16, discard: 0 },
    });
    for (const cardId of state.decks.OPORTUNIDADE.draw) expect(JSON.stringify(view)).not.toContain(cardId);
  });
});
