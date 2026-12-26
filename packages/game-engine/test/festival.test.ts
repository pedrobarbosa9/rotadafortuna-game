import type { GroupId } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { FESTIVAL_RENT_MULTIPLIER, applyAction, findInvariantViolations, rentFor, rollOutlook } from '../src';
import { Appraiser } from '../src/bot/worth';
import { GROUPS } from '../src/data/titles';
import { TestGame } from '../src/testing';

const party = (groupId: GroupId, turnsLeft = 4, players = 2): TestGame => {
  const game = new TestGame({ players, rules: { festival: true } });
  game.state.festival = { groupId, turnsLeft };
  return game;
};

/** Passa a vez sorteando sempre o primeiro grupo da lista. */
const pass = (game: TestGame, playerId: string) => {
  game.state.phase = 'PROPERTY_MANAGEMENT';
  game.state.hasRolled = true;
  const result = applyAction(game.state, playerId, { type: 'END_TURN' }, { rng: { int: () => 0 }, now: game.now });
  game.state = result.state;
  expect(findInvariantViolations(result.state)).toEqual([]);
  return result.events;
};

describe('festa nos bairros', () => {
  it('começa com a partida, dura duas rodadas e muda de grupo', () => {
    const game = new TestGame({ players: 3, rules: { festival: true } });
    const first = game.state.festival!;
    expect(first.turnsLeft).toBe(6);
    for (let left = 5; left >= 1; left--) {
      expect(pass(game, game.state.currentPlayerId).some(({ type }) => type === 'FESTIVAL_STARTED')).toBe(false);
      expect(game.state.festival).toEqual({ ...first, turnsLeft: left });
    }
    const events = pass(game, game.state.currentPlayerId);
    expect(events.map(({ type }) => type)).toEqual(['TURN_STARTED', 'FESTIVAL_STARTED']);
    expect(events[1]).toMatchObject({ groupId: game.state.festival!.groupId, turns: 6 });
    expect(game.state.festival!.groupId).not.toBe(first.groupId);
  });

  it('nunca sorteia o mesmo grupo duas vezes seguidas, e todos os outros podem sair', () => {
    for (const { id } of GROUPS) {
      const found = new Set<GroupId>();
      for (let pick = 0; pick < GROUPS.length - 1; pick++) {
        const game = party(id, 1);
        game.state.phase = 'PROPERTY_MANAGEMENT';
        const { state } = applyAction(game.state, 'a', { type: 'END_TURN' }, { rng: { int: () => pick }, now: game.now });
        found.add(state.festival!.groupId);
      }
      expect(found.size).toBe(GROUPS.length - 1);
      expect(found.has(id)).toBe(false);
    }
  });

  it('dobra o aluguel vazio, com o grupo e construído, e diz na cobrança que foi a festa', () => {
    const game = party('salvador').give('b', 'pelourinho');
    const usual = new TestGame().give('b', 'pelourinho');
    expect(rentFor(game.state, 'pelourinho', 7)).toBe(FESTIVAL_RENT_MULTIPLIER * rentFor(usual.state, 'pelourinho', 7));
    for (const level of [0, 1, 4, 5]) {
      game.giveGroup('b', 'salvador', level);
      usual.giveGroup('b', 'salvador', level);
      expect(rentFor(game.state, 'pelourinho', 7)).toBe(FESTIVAL_RENT_MULTIPLIER * rentFor(usual.state, 'pelourinho', 7));
    }
    const at = 5;
    const rent = rentFor(game.state, 'pelourinho', 7);
    game.setCash('a', rent).place('a', at - 3).roll('a', 1, 2);
    expect(game.lastEvents).toContainEqual(expect.objectContaining({ type: 'MONEY', reason: 'RENT', amount: rent, inFestival: true }));
    expect(game.player('a').cash).toBe(0);
  });

  it('fora dela o aluguel é o de sempre, sem marca, e empresa nunca entra', () => {
    const game = party('brasilia').give('b', 'pelourinho', 'boitata').place('a', 2).roll('a', 1, 2);
    expect(game.lastEvents.find(({ type }) => type === 'MONEY')).not.toHaveProperty('inFestival');
    const usual = new TestGame().give('b', 'boitata');
    expect(rentFor(game.state, 'boitata', 7)).toBe(rentFor(usual.state, 'boitata', 7));
  });

  it('hipotecado continua sem cobrar, e a dívida que não coube no saldo guarda a marca', () => {
    const game = party('salvador').give('b', 'pelourinho').mortgaged('pelourinho').place('a', 2).roll('a', 1, 2);
    expect(game.has('RENT_SKIPPED')).toBe(true);

    const broke = party('salvador').giveGroup('b', 'salvador', 5).give('a', 'cidade-velha').setCash('a', 0).place('a', 2).roll('a', 1, 2);
    expect(broke.state.debts[0]).toMatchObject({ reason: 'RENT', inFestival: true, awaitingDebtor: true });
  });

  it('o aviso de antes dos dados já conta com ela', () => {
    const game = party('salvador').give('b', 'pelourinho').place('a', 0);
    const usual = new TestGame().give('b', 'pelourinho').place('a', 0);
    expect(rollOutlook(game.state, 'a').worst!.rent).toBe(2 * rollOutlook(usual.state, 'a').worst!.rent);
  });

  it('para o bot, o terreno em festa vale mais, mas não como se ela não fosse acabar', () => {
    const worth = (game: TestGame): number => new Appraiser(game.state, null).worth(game.state, 'b');
    const gain = (groupId: GroupId): number => {
      const bare = party(groupId);
      const owner = party(groupId).giveGroup('b', 'salvador', 3);
      return worth(owner) - worth(bare);
    };
    const usual = gain('brasilia');
    const festive = gain('salvador');
    expect(festive).toBeGreaterThan(usual);
    expect(festive).toBeLessThan(usual * 1.5);
  });

  it('desligada, não existe nem gasta sorteio', () => {
    const game = new TestGame().give('b', 'pelourinho');
    expect(game.state.festival).toBeNull();
    expect(() => game.roll('a', 1, 2)).not.toThrow();
  });
});
