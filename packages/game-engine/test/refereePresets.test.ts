import { GOAL_PERCENT_OPTIONS, RULE_LIMITS, type TableRules } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { CLASSIC, PRESETS, worthGoalOf } from '../src';
import { chooseBotMove, chooseRandomMove } from '../src/testing';
import { Tally, referee } from './refereeMatch';

type Edge = 'min' | 'max';
const numbersAt = (edge: Edge): Partial<TableRules> =>
  Object.fromEntries(Object.entries(RULE_LIMITS).map(([rule, limits]) => [rule, limits[edge]]));

/** As pontas de tudo que o anfitrião pode mudar, juntas: é onde os parâmetros mais brigam entre si. */
const TABLES: [name: string, rules: TableRules, alsoRequired?: string[]][] = [
  ...PRESETS.filter(({ id }) => id !== CLASSIC.id).map(({ name, rules }): [string, TableRules] => [name, rules]),
  ['tudo no mínimo', { ...CLASSIC.rules, ...numbersAt('min'), housesPerHotel: 3, doublesFullGroupRent: false, auctionOnDecline: true }],
  ['tudo no máximo', { ...CLASSIC.rules, ...numbersAt('max'), auctionOnDecline: true }],
  ['construindo onde se para', { ...CLASSIC.rules, buildRule: 'ON_VISIT' }, ['BUILDING_SOLD', 'construiu sem o grupo']],
  ['construindo em qualquer terreno', { ...CLASSIC.rules, buildRule: 'ANY_LAND', auctionOnDecline: true }, ['BUILDING_SOLD', 'GROUP_LIQUIDATED', 'construiu sem o grupo']],
  ['com prêmio na Praça Livre', { ...CLASSIC.rules, squarePrize: true }, ['MONEY:SQUARE_PRIZE', 'MONEY:BAIL', 'MONEY:TAX']],
  ['com dois títulos no começo', { ...CLASSIC.rules, startingTitles: 2 }, ['TITLES_DEALT', 'MONEY:DEAL_BALANCE']],
  ['com três títulos no começo, na Rápida', { ...PRESETS[1]!.rules, startingTitles: 3 }, ['TITLES_DEALT', 'MONEY:DEAL_BALANCE', 'BUILDING_SOLD']],
  ['com festa nos bairros', { ...CLASSIC.rules, festival: true }, ['FESTIVAL_STARTED', 'BUILDING_SOLD']],
  ['com festa e tudo o mais ligado', { ...PRESETS[1]!.rules, festival: true, squarePrize: true, startingTitles: 2, buildRule: 'ON_VISIT' }, ['FESTIVAL_STARTED', 'MONEY:SQUARE_PRIZE']],
  ['três casas e hotel a 200%', { ...CLASSIC.rules, housesPerHotel: 3, hotelRentPercent: 200 }, ['BUILDING_SOLD', 'GROUP_LIQUIDATED']],
];

describe.each(TABLES)('regras da mesa, segundo o juiz: %s', (_name, rules, alsoRequired = []) => {
  const tally = new Tally();

  it('em 40 partidas de jogadas aleatórias, algumas com abandonos', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const withAbandons = seed % 4 === 0;
      tally.add(referee({ seed: seed + 20_000, players: 2 + (seed % 5), rules, choose: chooseRandomMove, maxMoves: 1_200, withAbandons }));
    }
  }, 120_000);

  it('em 10 partidas de bots com relógio', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const timeLimitMs = 90 * 60_000;
      tally.add(referee({ seed: seed + 30_000, players: 2 + (seed % 5), rules, choose: chooseBotMove, maxMoves: 6_000, timeLimitMs }));
    }
  }, 120_000);

  it('passando por construções, aluguéis e falências', () => {
    expect(tally.rare(['BUILT', 'PLAYER_ELIMINATED', 'MONEY:RENT', 'MONEY:SALARY', ...alsoRequired])).toEqual([]);
  });
});

describe('meta de patrimônio, segundo o juiz', () => {
  const tally = new Tally();

  it.each(GOAL_PERCENT_OPTIONS)('em 20 partidas de bots com a meta de %i%%, metade com relógio e algumas com abandonos', (goalPercent) => {
    for (let seed = 1; seed <= 20; seed++) {
      const { rules } = PRESETS[seed % PRESETS.length]!;
      const worthGoal = worthGoalOf({ goalPercent, rules })!;
      const clock = seed % 2 === 0 ? { timeLimitMs: 120 * 60_000 } : {};
      tally.add(
        referee({ seed: seed + 40_000, players: 2 + (seed % 5), rules, choose: chooseBotMove, maxMoves: 6_000, worthGoal, withAbandons: seed % 5 === 0, ...clock }),
      );
    }
  }, 120_000);

  it('quase todas acabam pela meta', () => {
    expect(tally.rare(['GAME_OVER:GOAL'])).toEqual([]);
  });
});
