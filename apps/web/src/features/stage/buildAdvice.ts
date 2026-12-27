import {
  GROUPS,
  HOTEL_LEVEL,
  getGroup,
  getPlayer,
  getProperty,
  getPropertyActions,
  getTitle,
  isActive,
  landsOfGroup,
  ownsGroup,
  propertiesOf,
} from '@rota/game-engine';
import { formatMoney, type GameView, type LandTitle, type PlayerId, type PropertyId } from '@rota/shared';

export interface BuildAdvice {
  text: string;
  /** Se dá para construir agora. */
  canBuild?: boolean;
  /** Uma pessoa que tem, sozinha, tudo o que falta para fechar um grupo. */
  deal?: { toId: PlayerId; propertyIds: PropertyId[] };
}

/** A construção que mais aumenta o aluguel. Vale para todos os terrenos (um teste confere). */
const BIGGEST_JUMP = 3;

const list = (items: string[]): string => new Intl.ListFormat('pt-BR').format(items);

/** O grupo mais perto de fechar: primeiro o que falta menos, e entre iguais o que uma troca só resolve. */
function closestGroup(state: GameView, playerId: PlayerId): { groupId: string; missing: LandTitle[]; holder: PlayerId | null } | null {
  const [best] = GROUPS.flatMap(({ id }) => {
    const lands = landsOfGroup(id);
    const missing = lands.filter((land) => getProperty(state, land.id).ownerId !== playerId);
    if (missing.length === 0 || missing.length === lands.length) return [];
    const owners = new Set(missing.map((land) => getProperty(state, land.id).ownerId));
    const [only] = owners;
    return [{ groupId: id, missing, holder: owners.size === 1 ? (only ?? null) : null }];
  }).sort((a, b) => a.missing.length - b.missing.length || Number(b.holder !== null) - Number(a.holder !== null));
  return best ?? null;
}

/**
 * Uma frase sobre construir, para o fim do turno: o que dá para fazer agora ou, se nada dá, o que falta. Construir decide
 * a partida, e quem está começando não tem como adivinhar que depende de juntar a cor inteira.
 */
export function buildAdvice(state: GameView, playerId: PlayerId): BuildAdvice {
  const lands = propertiesOf(state, playerId)
    .map(getTitle)
    .filter((title): title is LandTitle => title.kind === 'LAND');
  const { buildRule } = state.ruleset;
  const visited = lands.find(({ id }) => id === state.openVisit);
  if (visited) {
    const { build } = getPropertyActions(state, playerId, visited.id);
    if (build.allowed) return { text: `Você parou em ${visited.name}: pode construir ali agora, por ${formatMoney(visited.buildCost)}.`, canBuild: true };
  }
  const ready = lands.find(({ id }) => getPropertyActions(state, playerId, id).build.allowed);
  if (ready) {
    const text = ownsGroup(state, playerId, ready.groupId)
      ? `${getGroup(ready.groupId).name} está completo: construa para cobrar bem mais.${getProperty(state, ready.id).level < BIGGEST_JUMP ? ' O maior salto do aluguel vem na terceira casa.' : ''}`
      : `Nesta mesa dá para construir em qualquer terreno seu. ${ready.name}: ${formatMoney(ready.buildCost)}.`;
    return { text, canBuild: true };
  }
  const whole = GROUPS.find(({ id }) => ownsGroup(state, playerId, id));
  if (whole) return { text: blockedText(state, playerId, whole.id) };
  if (buildRule === 'ANY_LAND') return { text: 'Nesta mesa dá para construir em qualquer terreno seu, na sua vez.' };

  const start = buildRule === 'ON_VISIT' ? 'Para construir, pare em um terreno seu ou complete um grupo.' : 'Para construir, é preciso ter o grupo completo.';
  const closest = closestGroup(state, playerId);
  if (!closest) return { text: start };
  const { groupId, missing, holder } = closest;
  const names = missing.map((land) => {
    const { ownerId } = getProperty(state, land.id);
    if (holder) return land.name;
    return `${land.name} (${ownerId ? `de ${getPlayer(state, ownerId).name}` : 'livre'})`;
  });
  const isFree = missing.every((land) => getProperty(state, land.id).ownerId === null);
  const verb = missing.length === 1 ? 'Falta' : 'Faltam';
  const free = missing.length === 1 ? `${missing[0]!.name}, ainda sem dono` : `${list(missing.map(({ name }) => name))}, ainda sem dono`;
  const what = isFree ? free : holder ? `${list(names)}, de ${getPlayer(state, holder).name}` : list(names);
  return {
    text: `${start} ${verb} ${what}, para fechar ${getGroup(groupId).name}.`,
    ...(holder && isActive(state, holder) ? { deal: { toId: holder, propertyIds: missing.map(({ id }) => id) } } : {}),
  };
}

/** O grupo é da pessoa, mas algo impede a próxima construção. */
function blockedText(state: GameView, playerId: PlayerId, groupId: string): string {
  const { name } = getGroup(groupId);
  const open = landsOfGroup(groupId).filter(({ id }) => getProperty(state, id).level < HOTEL_LEVEL);
  if (open.length === 0) return `${name} já tem hotel em todos os terrenos.`;
  const missing = open[0]!.buildCost - getPlayer(state, playerId).cash;
  if (missing > 0) return `${name} está completo. Para construir nele, faltam ${formatMoney(missing)}.`;
  const reason = open.map(({ id }) => getPropertyActions(state, playerId, id).build.reason).find((text) => text !== null);
  return `${name} está completo. ${reason}`;
}
