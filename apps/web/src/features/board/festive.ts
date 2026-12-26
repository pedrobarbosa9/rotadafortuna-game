import { getTitle } from '@rota/game-engine';
import type { GroupId, PropertyId } from '@rota/shared';

/** Se este título está no grupo em festa. Empresas não têm grupo. */
export function isFestive(propertyId: PropertyId, festivalGroup: GroupId | null): boolean {
  const title = getTitle(propertyId);
  return title.kind === 'LAND' && title.groupId === festivalGroup;
}
