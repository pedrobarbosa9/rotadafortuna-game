import { GROUPS, getProperty, isActive, isBlockedByBuildings, landsOfGroup } from '@rota/game-engine';
import type { GameView, GroupId, PlayerId, PropertyId } from '@rota/shared';

/** Uma troca que fecha um grupo com uma pessoa só. */
export interface Shortcut {
  groupId: GroupId;
  toId: PlayerId;
  propertyIds: PropertyId[];
}

/** Mais do que isto é uma lista para estudar, e não um atalho. */
const MOST_SHORTCUTS = 3;

/**
 * Por onde começar a negociar: os grupos em que a pessoa já tem algo e tudo o que falta está com alguém. São as trocas que
 * mudam a partida, e achá-las olhando o tabuleiro é o que mais demora.
 */
export function groupShortcuts(state: GameView, playerId: PlayerId): Shortcut[] {
  return GROUPS.flatMap(({ id: groupId }) => {
    const lands = landsOfGroup(groupId);
    const missing = lands.filter((land) => getProperty(state, land.id).ownerId !== playerId);
    const toId = missing.length < lands.length ? missing[0] && getProperty(state, missing[0].id).ownerId : null;
    if (!toId || !isActive(state, toId)) return [];
    const isOneTrade = missing.every((land) => getProperty(state, land.id).ownerId === toId && !isBlockedByBuildings(state, land.id));
    return isOneTrade ? [{ groupId, toId, propertyIds: missing.map((land) => land.id) }] : [];
  })
    .sort((a, b) => a.propertyIds.length - b.propertyIds.length)
    .slice(0, MOST_SHORTCUTS);
}
