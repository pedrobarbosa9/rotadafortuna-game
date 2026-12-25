import type { Money, PlayerId, PropertyId } from '@rota/shared';
import type { Draft } from '../core/draft';
import { shuffle } from '../core/rng';
import { getProperty } from '../core/selectors';
import { TITLES, getTitle, landsOfGroup } from '../data/titles';

/** Se este título daria à pessoa o grupo inteiro. Ninguém começa podendo construir sem ter jogado. */
function closesGroup({ state }: Draft, id: PropertyId, playerId: PlayerId): boolean {
  const title = getTitle(id);
  return title.kind === 'LAND' && landsOfGroup(title.groupId).every((land) => land.id === id || getProperty(state, land.id).ownerId === playerId);
}

/**
 * Sorteia os títulos do começo, um por pessoa a cada rodada, e completa em dinheiro quem ficou com os mais baratos: todos
 * partem com o mesmo patrimônio. Devolve quanto o sorteio acrescentou ao de cada um.
 */
export function dealStartingTitles(draft: Draft): Money {
  const { state } = draft;
  const count = state.ruleset.startingTitles;
  // Sem sorteio nenhum: as partidas de antes desta regra precisam gastar os mesmos números no replay.
  if (count === 0) return 0;
  const pile = shuffle(TITLES.map(({ id }) => id), draft.rng);
  const dealt = state.order.map((playerId) => ({ playerId, propertyIds: [] as PropertyId[] }));
  for (let round = 0; round < count; round++) {
    for (const { playerId, propertyIds } of dealt) {
      const [id] = pile.splice(pile.findIndex((candidate) => !closesGroup(draft, candidate, playerId)), 1);
      state.properties[id!]!.ownerId = playerId;
      propertyIds.push(id!);
    }
  }
  const worthOf = (ids: readonly PropertyId[]): Money => ids.reduce((sum, id) => sum + getTitle(id).price, 0);
  const most = Math.max(...dealt.map(({ propertyIds }) => worthOf(propertyIds)));
  for (const { playerId, propertyIds } of dealt) draft.emit({ type: 'TITLES_DEALT', playerId, propertyIds });
  for (const { playerId, propertyIds } of dealt) draft.transfer('BANK', playerId, most - worthOf(propertyIds), 'DEAL_BALANCE');
  return most;
}
