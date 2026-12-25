import { TestGame } from '@rota/game-engine/testing';
import { expect, it } from 'vitest';
import { groupShortcuts } from '../src/features/trade/shortcuts';

const table = (): TestGame => new TestGame({ players: 3 });
const groups = (game: TestGame): string[] => groupShortcuts(game.state, 'a').map(({ groupId }) => groupId);

it('mostra os grupos que uma troca só fecha, do mais perto para o mais longe', () => {
  const game = table().give('a', 'pelourinho', 'cidade-velha').give('b', 'rio-vermelho', 'barra').give('c', 'umarizal');
  expect(groupShortcuts(game.state, 'a')).toEqual([
    { groupId: 'belem', toId: 'c', propertyIds: ['umarizal'] },
    { groupId: 'salvador', toId: 'b', propertyIds: ['rio-vermelho', 'barra'] },
  ]);
});

it('deixa de fora o que está livre, espalhado, completo ou em que a pessoa não tem nada', () => {
  expect(groups(table().give('a', 'cidade-velha'))).toEqual([]);
  expect(groups(table().give('a', 'pelourinho').give('b', 'barra').give('c', 'rio-vermelho'))).toEqual([]);
  expect(groups(table().giveGroup('a', 'belem'))).toEqual([]);
  expect(groups(table().giveGroup('b', 'belem'))).toEqual([]);
});

it('não sugere o que as regras recusariam', () => {
  const built = new TestGame({ players: 3, rules: { buildRule: 'ANY_LAND' } }).give('a', 'cidade-velha').give('b', 'umarizal').setLevel('umarizal', 1);
  expect(groups(built)).toEqual([]);
});

it('são no máximo três', () => {
  const game = table()
    .give('a', 'cidade-velha', 'urca', 'asa-sul', 'pelourinho')
    .give('b', 'umarizal', 'vila-madalena', 'lago-sul', 'rio-vermelho', 'barra');
  expect(groups(game)).toHaveLength(3);
  expect(groups(game)).not.toContain('salvador');
});
