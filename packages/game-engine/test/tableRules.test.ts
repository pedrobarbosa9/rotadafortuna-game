import { RULE_LIMITS, roomSettingsSchema, tableRulesSchema, type TableRules } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { CLASSIC, DEFAULT_SETTINGS, LANDS, PRESETS, createRuleset, presetOf, rentFor, rentTable, timeLeft, worthOf } from '../src';
import { TestGame } from '../src/testing';
import { expectRule } from './helpers';

const rent = (rules: Partial<TableRules>, level: number): number =>
  rentFor(new TestGame({ rules }).giveGroup('b', 'salvador', level).state, 'pelourinho', 7);

describe('conjuntos de regras', () => {
  it('todos passam pela mesma validação que o servidor faz', () => {
    for (const { rules, timeLimitMinutes } of PRESETS) {
      expect(roomSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, timeLimitMinutes, rules }).success).toBe(true);
    }
    expect(DEFAULT_SETTINGS).toMatchObject({ maxPlayers: 6, timeLimitMinutes: null, rules: CLASSIC.rules, allowsSpectators: false });
  });

  it('o nome vem sempre dos valores: um só diferente já é uma mesa personalizada', () => {
    for (const { id, rules } of PRESETS) {
      expect(presetOf({ ...rules }).id).toBe(id);
      expect(createRuleset(rules).id).toBe(id);
      expect(presetOf({ ...rules, bail: 60_000 }).id).toBe('personalizada');
    }
  });

  it('a Clássica continua com os valores do livro', () => {
    expect(createRuleset(CLASSIC.rules)).toMatchObject({
      auctionOnDecline: false,
      economy: {
        startingCash: 1_500_000, salary: 100_000, bail: 50_000, monopolyRentMultiplier: 2, housesPerHotel: 4, hotelRentPercent: 100,
        decisionMs: 90_000, auction: { initialMs: 20_000, extendMs: 10_000, lateExtendMs: 5_000 },
      },
    });
  });
});

describe('limites', () => {
  it.each(Object.entries(RULE_LIMITS))('%s aceita as duas pontas e recusa o que passa delas', (rule, { min, max, step }) => {
    const accepts = (value: unknown): boolean => tableRulesSchema.safeParse({ ...CLASSIC.rules, [rule]: value }).success;
    expect([min, max, min + step].map(accepts)).toEqual([true, true, true]);
    expect([min - step, max + step, min + 1, min + 0.5, -min, Number.NaN, Infinity, `${min}`, null].some(accepts)).toBe(false);
  });

  it('casas por hotel são 3 ou 4, e nada além das regras conhecidas entra', () => {
    const accepts = (extra: object): boolean => tableRulesSchema.safeParse({ ...CLASSIC.rules, ...extra }).success;
    expect([3, 4].map((housesPerHotel) => accepts({ housesPerHotel }))).toEqual([true, true]);
    expect([0, 2, 5, '4'].some((housesPerHotel) => accepts({ housesPerHotel }))).toBe(false);
    expect(accepts({ bankReserve: 1 })).toBe(false);
  });

  it('a reserva do banco cobre a mesa cheia com o maior caixa inicial', () => {
    const game = new TestGame({ players: 6, rules: { startingCash: RULE_LIMITS.startingCash.max } });
    expect(game.state.bank).toMatchObject({ cash: 40_000_000 - 6 * 4_000_000, issued: 0 });
  });
});

describe('dinheiro da mesa', () => {
  it.each([RULE_LIMITS.startingCash.min, 2_000_000, RULE_LIMITS.startingCash.max])('todos começam com %i', (startingCash) => {
    const game = new TestGame({ players: 3, rules: { startingCash } });
    expect(Object.values(game.state.players).map(({ cash }) => cash)).toEqual([startingCash, startingCash, startingCash]);
  });

  it.each([RULE_LIMITS.salary.min, 70_000, RULE_LIMITS.salary.max])('o Início paga %i', (salary) => {
    const game = new TestGame({ rules: { salary } }).place('a', 39).setCash('a', 0).roll('a', 5, 6);
    expect(game.player('a').cash).toBe(salary);
  });

  it.each([RULE_LIMITS.bail.min, RULE_LIMITS.bail.max])('a fiança custa %i', (bail) => {
    const game = new TestGame({ rules: { bail } }).jail('a').setCash('a', bail).act('a', { type: 'PAY_BAIL' });
    expect(game.player('a')).toMatchObject({ cash: 0, jailed: false });
  });
});

describe('aluguel', () => {
  it('o grupo completo dobra o terreno vazio, ou não, conforme a mesa', () => {
    expect(rent({}, 0)).toBe(18_000);
    expect(rent({ doublesFullGroupRent: false }, 0)).toBe(9_000);
  });

  it.each([[100, 480_000], [125, 600_000], [200, 960_000]])('com o hotel a %i%%, o Pelourinho cobra %i', (hotelRentPercent, amount) => {
    expect(rent({ hotelRentPercent }, 5)).toBe(amount);
    expect(rent({ hotelRentPercent }, 3)).toBe(290_000);
  });

  it('continua subindo a cada construção, em qualquer mesa', () => {
    for (const housesPerHotel of [3, 4] as const) {
      for (let hotelRentPercent = 100; hotelRentPercent <= 200; hotelRentPercent += 25) {
        const { economy } = createRuleset({ ...CLASSIC.rules, housesPerHotel, hotelRentPercent });
        for (const land of LANDS) {
          const { basic, fullGroup, built } = rentTable(land, economy);
          const values = [basic, fullGroup, ...built.map((item) => item.rent)];
          expect(values).toEqual([...new Set(values)].sort((a, b) => a - b));
          expect(built).toHaveLength(housesPerHotel + 1);
        }
      }
    }
  });
});

describe('hotel depois de três casas', () => {
  const table = (level: number): TestGame => new TestGame({ rules: { housesPerHotel: 3 } }).giveGroup('a', 'belem', level);
  const build = (game: TestGame, propertyId: string): TestGame => game.act('a', { type: 'BUILD', propertyId });

  it('a quarta construção é o hotel, e devolve as três casas', () => {
    const game = build(table(3), 'umarizal');
    expect(game.property('umarizal').level).toBe(5);
    expect(game.state.bank).toMatchObject({ houses: 45, hotels: 11 });
    expect(game.lastEvents[0]).toMatchObject({ type: 'BUILT', level: 5 });
    expectRule('MAX_LEVEL', () => build(game, 'umarizal'));
    // O vizinho com três casas está a uma construção de distância: a uniformidade continua valendo.
    expect(build(game, 'cidade-velha').property('cidade-velha').level).toBe(5);
  });

  it('com duas casas em um terreno, o outro ainda não recebe o hotel', () => {
    expectRule('UNEVEN', () => build(table(3).setLevel('cidade-velha', 2), 'umarizal'));
  });

  it('vendido, o hotel volta a três casas, pela metade de uma construção', () => {
    const game = table(5).setCash('a', 0).act('a', { type: 'SELL_BUILDING', propertyId: 'umarizal' });
    expect(game.property('umarizal').level).toBe(3);
    expect(game.player('a').cash).toBe(25_000);
  });

  it('vale quatro construções no patrimônio e na venda do grupo', () => {
    const game = table(5).setCash('a', 0);
    expect(worthOf(game.state, 'a').buildings).toBe(2 * 4 * 25_000);
    expect(game.act('a', { type: 'LIQUIDATE_GROUP', groupId: 'belem' }).player('a').cash).toBe(2 * 4 * 25_000);
  });
});

describe('tempo', () => {
  it.each([RULE_LIMITS.decisionSeconds.min, 45, RULE_LIMITS.decisionSeconds.max])('a primeira decisão do turno tem %i segundos', (decisionSeconds) => {
    const game = new TestGame({ rules: { decisionSeconds }, timeLimitMs: 3_600_000 });
    expect(timeLeft(game.state.turnTimer!, game.now)).toBe(decisionSeconds * 1_000);
    expect(game.runOut(1, 2).state.currentPlayerId).toBe('b');
  });

  it.each([[15, 7_500, 5_000], [20, 10_000, 5_000], [60, 30_000, 15_000]])(
    'um leilão de %i segundos garante %i ms aos primeiros lances e %i ms aos demais',
    (auctionSeconds, early, late) => {
      const game = new TestGame({ players: 2, rules: { auctionOnDecline: true, auctionSeconds } }).roll('a', 1, 2);
      game.act('a', { type: 'DECLINE_PURCHASE' });
      const left = (): number => timeLeft(game.state.auction!.timer, game.now);
      expect(left()).toBe(auctionSeconds * 1_000);
      for (let bid = 1; bid <= 11; bid++) {
        game.now += left() - 1;
        game.act(bid % 2 ? 'b' : 'a', { type: 'BID', amount: bid * 10_000 });
        expect(left()).toBe(bid <= 10 ? early : late);
      }
    },
  );
});
