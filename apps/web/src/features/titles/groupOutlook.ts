import { getGroup, getProperty, getTitle, landsOfGroup } from '@rota/game-engine';
import type { GameView, LandTitle, PlayerId, PropertyId } from '@rota/shared';

export interface GroupOutlook {
  name: string;
  /** Os outros terrenos da cor. */
  others: { land: LandTitle; ownerId: PlayerId | null }[];
  /** Quem fecharia o grupo se ficasse com este terreno. Null se ninguém está a uma peça disso. */
  closesFor: PlayerId | null;
}

/** Como está o grupo de um terreno que alguém pode comprar agora. Null para empresas. */
export function groupOutlook(state: GameView, propertyId: PropertyId): GroupOutlook | null {
  const title = getTitle(propertyId);
  if (title.kind !== 'LAND') return null;
  const others = landsOfGroup(title.groupId)
    .filter(({ id }) => id !== propertyId)
    .map((land) => ({ land, ownerId: getProperty(state, land.id).ownerId }));
  const [first] = others;
  const isHeldByOne = first?.ownerId !== null && others.every(({ ownerId }) => ownerId === first?.ownerId);
  return { name: getGroup(title.groupId).name, others, closesFor: isHeldByOne ? (first?.ownerId ?? null) : null };
}
