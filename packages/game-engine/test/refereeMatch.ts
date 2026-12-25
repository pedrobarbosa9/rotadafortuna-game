import { PAWNS, PLAYER_COLORS, type GameEvent, type GameState, type TableRules } from '@rota/shared';
import { applyAction, applySystemAction, createGame, createRuleset, deadlineOf, type Rng, type SystemAction } from '../src';
import { describe, expect, it } from 'vitest';
import { chooseBotMove, chooseRandomMove, seededRng, type BotMove } from '../src/testing';
import { Referee, type Deadline } from './referee';

export interface Played {
  events: GameEvent[];
  rarities: string[];
}

export interface Match {
  seed: number;
  players: number;
  rules: TableRules;
  choose: (state: GameState, rng: Rng) => BotMove;
  maxMoves: number;
  withAbandons?: boolean;
  /** Com relógio, e com gente que às vezes demora mais do que o prazo da decisão ou do leilão. */
  timeLimitMs?: number;
  worthGoal?: number;
}

/** O primeiro prazo vencido, na ordem em que o servidor os atende. */
function dueNow(state: GameState, now: number): { deadline: Deadline; action: SystemAction } | null {
  const isDue = (timer: GameState['clock'] | undefined): boolean => Boolean(timer) && now >= deadlineOf(timer!)!;
  if (isDue(state.clock)) return { deadline: 'GAME', action: { type: 'TIME_UP' } };
  if (isDue(state.auction?.timer)) return { deadline: 'AUCTION', action: { type: 'AUCTION_TIMEOUT' } };
  return isDue(state.turnTimer) ? { deadline: 'TURN', action: { type: 'TURN_TIMEOUT' } } : null;
}

/** Joga uma partida inteira com o juiz conferindo cada evento. Devolve os tipos de evento vistos. */
export function referee({ seed, players, rules, choose, maxMoves, withAbandons, timeLimitMs, worthGoal }: Match): Played {
  const rng = seededRng(seed);
  const seats = Array.from({ length: players }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    color: PLAYER_COLORS[i]!,
    pawn: PAWNS[i]!,
  }));
  const game = createGame(
    { id: `juiz-${seed}`, ruleset: createRuleset(rules), timeLimitMs: timeLimitMs ?? null, worthGoal: worthGoal ?? null, players: seats },
    { rng, now: 0 },
  );
  const judge = new Referee(rules, worthGoal);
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

  let now = 0;
  for (let move = 1; move <= maxMoves && state.phase !== 'GAME_OVER'; move++) {
    now += timeLimitMs !== undefined && rng.int(12) === 0 ? 95_000 : 1_000;
    const context = { rng, now };
    const due = dueNow(state, now);
    if (due && timeLimitMs !== undefined) {
      judge.expire(due.deadline);
      const result = applySystemAction(state, due.action, context);
      state = result.state;
      review(result.events, due.action.type);
      continue;
    }
    const isAbandon = withAbandons && rng.int(150) === 0;
    const { playerId, action } = choose(state, rng);
    const result = isAbandon
      ? applySystemAction(state, { type: 'ABANDON', playerId: state.order[rng.int(players)]! }, context)
      : applyAction(state, playerId, action, context);
    state = result.state;
    review(result.events, isAbandon ? 'abandono' : action.type);
  }
  return { events: seen, rarities: judge.rarities };
}

/** Quantas vezes cada situação do livro apareceu nas partidas conferidas. */
export class Tally {
  private readonly counts = new Map<string, number>();

  add({ events, rarities }: Played): void {
    for (const key of [...rarities, ...events.map(keyOf)]) this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
  }

  /** As que apareceram menos de cinco vezes: o teste não prova nada sobre elas. */
  rare(required: string[]): string[] {
    return required.filter((key) => (this.counts.get(key) ?? 0) < 5);
  }
}

function keyOf(event: GameEvent): string {
  if (event.type === 'MONEY' || event.type === 'JAILED') return `${event.type}:${event.reason}`;
  if (event.type === 'RELEASED') return `RELEASED:${event.method}`;
  return event.type === 'GAME_OVER' ? `GAME_OVER:${event.result.reason}` : event.type;
}

const REQUIRED = [
  'JAILED:SPACE', 'JAILED:DOUBLES', 'JAILED:CARD',
  'RELEASED:BAIL', 'RELEASED:DOUBLES', 'RELEASED:CARD', 'JAIL_ROLL_FAILED',
  'MONEY:SALARY', 'MONEY:PURCHASE', 'MONEY:RENT', 'MONEY:TAX', 'MONEY:BONUS', 'MONEY:CARD',
  'MONEY:BAIL', 'MONEY:BUILD', 'MONEY:BUILDING_SALE', 'MONEY:MORTGAGE', 'MONEY:REDEEM', 'MONEY:TRADE',
  'MONEY:TRANSFER_FEE', 'MONEY:BANKRUPTCY',
  'RENT_SKIPPED', 'GROUP_LIQUIDATED', 'BUILDING_SOLD', 'DEBT_PENDING', 'TRADE_ACCEPTED', 'TRADE_CLOSED',
  'PLAYER_ELIMINATED', 'GAME_OVER:LAST_STANDING', 'GAME_OVER:AGREEMENT', 'END_ANSWERED', 'fiança obrigatória sem saldo',
];

/** Um arquivo de teste por conjunto de regras: assim rodam ao mesmo tempo. */
export function judgeRules(name: string, rules: TableRules, alsoRequired: string[] = []): void {
  describe(`${name}: o mecanismo cumpre o livro, segundo um juiz que não usa o código dele`, () => {
    const tally = new Tally();
    // Sementes ímpares com leilão e pares sem.
    const seeds = (count: number): number[] => Array.from({ length: count / 2 }, (_, i) => i * 2 + (rules.auctionOnDecline ? 1 : 2));

    it('em 100 partidas de jogadas aleatórias', () => {
      for (const seed of seeds(200)) {
        tally.add(referee({ seed, players: 2 + (seed % 5), rules, choose: chooseRandomMove, maxMoves: 1_200 }));
      }
    }, 120_000);

    it('em 20 partidas completas de bots, até a vitória', () => {
      for (const seed of seeds(40)) {
        tally.add(referee({ seed: seed * 7, players: 2 + (seed % 5), rules, choose: chooseBotMove, maxMoves: 8_000 }));
      }
    }, 120_000);

    it('em 60 partidas com abandonos em qualquer fase', () => {
      for (const seed of seeds(120)) {
        tally.add(
          referee({ seed: seed + 5_000, players: 4, rules, choose: chooseRandomMove, maxMoves: 600, withAbandons: true }),
        );
      }
    }, 120_000);

    it('passando por todas as situações que o livro descreve', () => {
      expect(tally.rare([...REQUIRED, ...alsoRequired])).toEqual([]);
    });
  });
}
