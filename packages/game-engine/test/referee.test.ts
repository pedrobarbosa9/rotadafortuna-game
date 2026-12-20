import { PAWNS, PLAYER_COLORS, type GameEvent, type GameState, type RulesetId } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { RULESETS, applyAction, applySystemAction, createGame, type Rng } from '../src';
import { chooseBotMove, chooseRandomMove, seededRng, type BotMove } from '../src/testing';
import { Referee } from './referee';

interface Match {
  seed: number;
  players: number;
  ruleset: RulesetId;
  choose: (state: GameState, rng: Rng) => BotMove;
  maxMoves: number;
  withAbandons?: boolean;
  timeLimitMs?: number;
}

/** Joga uma partida inteira com o juiz conferindo cada evento. Devolve os tipos de evento vistos. */
function referee({ seed, players, ruleset, choose, maxMoves, withAbandons, timeLimitMs }: Match): GameEvent[] {
  const rng = seededRng(seed);
  const seats = Array.from({ length: players }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    color: PLAYER_COLORS[i]!,
    pawn: PAWNS[i]!,
  }));
  const game = createGame(
    { id: `juiz-${seed}`, ruleset: RULESETS[ruleset], timeLimitMs: timeLimitMs ?? null, players: seats },
    { rng, now: 0 },
  );
  const judge = new Referee(ruleset);
  const seen: GameEvent[] = [];
  let { state } = game;
  const review = (events: GameEvent[], what: string): void => {
    try {
      for (const event of events) judge.read(event);
    } catch (error) {
      throw new Error(`semente ${seed}, ${what}: ${(error as Error).message}`, { cause: error });
    }
    const problems = judge.compare(state);
    if (problems.length > 0) throw new Error(`semente ${seed}, ${what}: ${problems.join('; ')}`);
    seen.push(...events);
  };
  review(game.events, 'início');

  for (let move = 1; move <= maxMoves && state.phase !== 'GAME_OVER'; move++) {
    const context = { rng, now: move * 1_000 };
    const isAbandon = withAbandons && rng.int(150) === 0;
    const { playerId, action } = choose(state, rng);
    const result = isAbandon
      ? applySystemAction(state, { type: 'ABANDON', playerId: state.order[rng.int(players)]! }, context)
      : applyAction(state, playerId, action, context);
    state = result.state;
    review(result.events, isAbandon ? 'abandono' : action.type);
  }
  return seen;
}

describe('o mecanismo cumpre o livro de regras, segundo um juiz que não usa o código dele', () => {
  const tally = new Map<string, number>();
  const count = (events: GameEvent[]): void => {
    for (const event of events) {
      const detail = event.type === 'MONEY' ? `:${event.reason}` : event.type === 'JAILED' ? `:${event.reason}` : '';
      const key = `${event.type}${event.type === 'RELEASED' ? `:${event.method}` : detail}`;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
  };

  it('em 200 partidas de jogadas aleatórias, nos dois modos', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const ruleset = seed % 2 ? 'leilao' : 'tradicional';
      count(referee({ seed, players: 2 + (seed % 5), ruleset, choose: chooseRandomMove, maxMoves: 1_200 }));
    }
  }, 120_000);

  it('em partidas completas de bots, até a vitória', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const ruleset = seed % 2 ? 'leilao' : 'tradicional';
      count(referee({ seed: seed * 7, players: 2 + (seed % 5), ruleset, choose: chooseBotMove, maxMoves: 8_000 }));
    }
  }, 120_000);

  it('com abandonos em qualquer fase', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const ruleset = seed % 2 ? 'leilao' : 'tradicional';
      count(
        referee({ seed: seed + 5_000, players: 4, ruleset, choose: chooseRandomMove, maxMoves: 600, withAbandons: true }),
      );
    }
  }, 120_000);

  it('passando por todas as situações que o livro descreve', () => {
    const required = [
      'JAILED:SPACE', 'JAILED:DOUBLES', 'JAILED:CARD',
      'RELEASED:BAIL', 'RELEASED:DOUBLES', 'RELEASED:CARD', 'JAIL_ROLL_FAILED',
      'MONEY:SALARY', 'MONEY:PURCHASE', 'MONEY:AUCTION', 'MONEY:RENT', 'MONEY:TAX', 'MONEY:BONUS', 'MONEY:CARD',
      'MONEY:BAIL', 'MONEY:BUILD', 'MONEY:BUILDING_SALE', 'MONEY:MORTGAGE', 'MONEY:REDEEM', 'MONEY:TRADE',
      'MONEY:TRANSFER_FEE', 'MONEY:BANKRUPTCY',
      'RENT_SKIPPED', 'GROUP_LIQUIDATED', 'BUILDING_SOLD', 'DEBT_PENDING', 'TRADE_ACCEPTED', 'TRADE_CLOSED',
      'AUCTION_WON', 'AUCTION_UNSOLD', 'PLAYER_ELIMINATED', 'GAME_OVER',
    ];
    const rare = required.filter((key) => (tally.get(key) ?? 0) < 5);
    expect(rare).toEqual([]);
  });
});
