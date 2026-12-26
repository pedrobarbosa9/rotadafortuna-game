import type { STARTING_TITLES_OPTIONS } from '@rota/shared';
import { describe, expect, it } from 'vitest';
import { CLASSIC, GROUPS, createGame, createRuleset, getTitle, netWorth, ownsGroup, propertiesOf } from '../src';
import { TITLES } from '../src/data/titles';
import { TestGame, seededRng } from '../src/testing';
import { CASH } from './helpers';

const start = (seed: number, players: number, startingTitles: (typeof STARTING_TITLES_OPTIONS)[number], worthGoal: number | null = null) =>
  createGame(
    {
      id: 'sorteio',
      ruleset: createRuleset({ ...CLASSIC.rules, startingTitles }),
      timeLimitMs: null,
      worthGoal,
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: 'ouro' as const, pawn: 'pipa' as const })),
    },
    { rng: seededRng(seed), now: 0 },
  );

describe('títulos no começo', () => {
  it('por padrão não há sorteio, e ele não gasta números do sorteador', () => {
    const { state, events } = start(1, 4, 0);
    expect(Object.values(state.properties).every(({ ownerId }) => ownerId === null)).toBe(true);
    expect(events.map(({ type }) => type)).toEqual(['GAME_STARTED', 'TURN_STARTED']);
    // Um passo a mais mudaria os baralhos de um replay antigo.
    expect(start(1, 4, 2).state.decks).toEqual(state.decks);
  });

  it.each([2, 3] as const)('com %i, todos recebem o mesmo tanto e partem com o mesmo patrimônio, sem grupo completo', (count) => {
    for (let seed = 1; seed <= 200; seed++) {
      const { state } = start(seed, 2 + (seed % 5), count);
      const worths = state.order.map((id) => netWorth(state, id));
      expect(new Set(worths).size).toBe(1);
      for (const id of state.order) {
        expect(propertiesOf(state, id)).toHaveLength(count);
        expect(GROUPS.some((group) => ownsGroup(state, id, group.id))).toBe(false);
      }
      // Quem recebeu os mais caros não ganha nada além deles.
      expect(Math.min(...state.order.map((id) => state.players[id]!.cash))).toBe(CASH);
    }
  });

  it('qualquer título pode sair, inclusive as empresas', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) for (const [id, { ownerId }] of Object.entries(start(seed, 6, 3).state.properties)) if (ownerId) seen.add(id);
    expect(seen.size).toBe(TITLES.length);
  });

  it('conta quem recebeu o quê e quanto o banco completou', () => {
    const { state, events } = start(3, 3, 2);
    const dealt = events.filter((event) => event.type === 'TITLES_DEALT');
    expect(dealt.map(({ playerId }) => playerId)).toEqual(state.order);
    for (const { playerId, propertyIds } of dealt) expect([...propertyIds].sort()).toEqual([...propertiesOf(state, playerId)].sort());
    const worth = (ids: string[]): number => ids.reduce((sum, id) => sum + getTitle(id).price, 0);
    const most = Math.max(...dealt.map(({ propertyIds }) => worth(propertyIds)));
    const paid = events.flatMap((event) => (event.type === 'MONEY' ? [[event.to, event.amount, event.reason]] : []));
    expect(paid).toEqual(dealt.filter(({ propertyIds }) => worth(propertyIds) < most).map(({ playerId, propertyIds }) => [playerId, most - worth(propertyIds), 'DEAL_BALANCE']));
  });

  it('a meta sobe com o que o sorteio deu a cada um: ninguém começa vencendo', () => {
    const goal = CASH * 1.5;
    const { state } = start(5, 4, 3, goal);
    expect(state.worthGoal! - goal).toBe(netWorth(state, state.order[0]!) - CASH);
    expect(state.phase).toBe('WAITING_FOR_ROLL');
    expect(start(5, 4, 0, goal).state.worthGoal).toBe(goal);
  });

  it('os títulos recebidos são como outros quaisquer: cobram aluguel e entram em trocas', () => {
    const game = new TestGame({ players: 2, rules: { startingTitles: 2 } });
    const [mine] = propertiesOf(game.state, 'a');
    const request = { cash: 10_000, propertyIds: [], cardIds: [] };
    game.act('a', { type: 'PROPOSE_TRADE', toId: 'b', offer: { cash: 0, propertyIds: [mine!], cardIds: [] }, request, acknowledgeMortgages: true });
    game.act('b', { type: 'ACCEPT_TRADE', tradeId: game.state.trades[0]!.id, acknowledgeMortgages: true });
    expect(game.property(mine!).ownerId).toBe('b');
  });
});
