import { HOTEL_LEVEL, getGroup, getTitle, landsOfGroup } from '@rota/game-engine';
import { followStreak, formatMoney, isManagement, isManagementMoney, type EconomyConfig, type GameEvent, type ManagementEvent, type Money, type PlayerId, type PropertyId, type Streak } from '@rota/shared';
import { buildingLabel } from '../../components/art/Buildings';
import type { EventLine, EventScene } from './describeEvent';

/** Várias obras, vendas ou hipotecas seguidas da mesma pessoa, contadas como uma coisa só. */
export interface StreakSummary {
  playerId: PlayerId;
  /** O primeiro acontecimento: identifica a sequência enquanto ela cresce. */
  seq: number;
  steps: number;
  /** "construiu 8 casas e 2 hotéis", sem o sujeito. */
  deed: string;
  /** Como cada terreno ficou e que títulos entraram: "Agora: Umarizal com 4 casas. Hipotecas: Saci Mobilidade". */
  places: string;
  /** Quanto entrou ou saiu ao todo. Null se houve dos dois: a soma não diria nada. */
  amount: Money | null;
  isIncome: boolean;
}

const list = (items: string[]): string => new Intl.ListFormat('pt-BR').format(items);
const count = (amount: number, one: string, many: string): string => `${amount} ${amount === 1 ? one : many}`;

const WORDS = {
  past: { build: 'construiu', sell: 'vendeu', mortgage: 'hipotecou', redeem: 'resgatou', now: 'Agora' },
  present: { build: 'constrói', sell: 'vende', mortgage: 'hipoteca', redeem: 'resgata', now: 'Depois' },
};

/** Resume acontecimentos seguidos de uma pessoa só. Null se não houver gestão entre eles. */
export function summarize(events: readonly GameEvent[], { housesPerHotel }: EconomyConfig, tense: keyof typeof WORDS = 'past'): StreakSummary | null {
  const steps = events.filter(isManagement);
  const [first] = steps;
  if (!first) return null;
  const words = WORDS[tense];
  const built = { houses: 0, hotels: 0 };
  const sold = { houses: 0, hotels: 0 };
  const emptied: string[] = [];
  const levels = new Map<PropertyId, number>();
  const mortgaged: string[] = [];
  const redeemed: string[] = [];
  for (const step of steps) {
    switch (step.type) {
      case 'BUILT':
        built[step.level === HOTEL_LEVEL ? 'hotels' : 'houses'] += 1;
        levels.set(step.propertyId, step.level);
        break;
      case 'BUILDING_SOLD':
        sold[step.level === housesPerHotel ? 'hotels' : 'houses'] += 1;
        levels.set(step.propertyId, step.level);
        break;
      case 'GROUP_LIQUIDATED':
        emptied.push(`tudo de ${getGroup(step.groupId).name}`);
        // O que se ergueu ali antes já não existe.
        for (const { id } of landsOfGroup(step.groupId)) levels.delete(id);
        break;
      case 'MORTGAGED':
        mortgaged.push(getTitle(step.propertyId).name);
        break;
      case 'REDEEMED':
        redeemed.push(getTitle(step.propertyId).name);
    }
  }
  const buildings = ({ houses, hotels }: typeof built): string[] => [
    ...(houses > 0 ? [count(houses, 'casa', 'casas')] : []),
    ...(hotels > 0 ? [count(hotels, 'hotel', 'hotéis')] : []),
  ];
  const deeds = [
    [words.redeem, redeemed.length > 0 ? [count(redeemed.length, 'hipoteca', 'hipotecas')] : []],
    [words.build, buildings(built)],
    [words.sell, [...buildings(sold), ...emptied]],
    [words.mortgage, mortgaged.length > 0 ? [count(mortgaged.length, 'título', 'títulos')] : []],
  ] as const;
  const done = deeds.filter(([, what]) => what.length > 0);
  const left = [...levels].map(([id, level]) => `${getTitle(id).name} ${level > 0 ? 'com ' : ''}${buildingLabel(level)}`);
  // Com uma coisa só, a lista de nomes não precisa repetir qual foi.
  const named = (label: string, names: string[]): string[] => (names.length === 0 ? [] : [done.length > 1 ? `${label}: ${list(names)}` : list(names)]);
  let [income, expense] = [0, 0];
  for (const event of events) {
    // Só o dinheiro da gestão: a dívida que ela paga também pode ser com o banco.
    if (!isManagementMoney(event)) continue;
    if (event.from === 'BANK') income += event.amount;
    else expense += event.amount;
  }
  return {
    playerId: first.playerId,
    seq: first.seq,
    steps: steps.length,
    deed: list(done.map(([verb, what]) => `${verb} ${list([...what])}`)),
    places: [...(left.length > 0 ? [`${words.now}: ${list(left)}`] : []), ...named('Hipotecas', mortgaged), ...named('Resgates', redeemed)].join('. '),
    amount: income > 0 && expense > 0 ? null : income || expense || null,
    isIncome: income > 0,
  };
}

/** A sequência que termina neste acontecimento, se houver mais de um passo nela. */
export function streakEndingAt(history: readonly GameEvent[], event: GameEvent, economy: EconomyConfig): StreakSummary | null {
  if (!isManagement(event)) return null;
  const at = history.lastIndexOf(event);
  if (at < 0) return null;
  let start = at;
  while (start > 0 && continues(history[start - 1]!, event)) start -= 1;
  // O dinheiro do último passo vem depois dele.
  let end = at + 1;
  while (end < history.length && !isManagement(history[end]!) && continues(history[end]!, event)) end += 1;
  const summary = summarize(history.slice(start, end), economy);
  return summary && summary.steps > 1 ? summary : null;
}

/** Se o acontecimento é da mesma sequência que `last`: gestão da mesma pessoa, ou o dinheiro de uma. */
const continues = (event: GameEvent, last: ManagementEvent): boolean =>
  followStreak({ playerId: last.playerId, steps: 1 }, event)?.playerId === last.playerId;

/** O histórico com cada sequência em uma peça só. */
export function foldStreaks(history: readonly GameEvent[]): GameEvent[][] {
  const pieces: GameEvent[][] = [];
  let streak = null as Streak | null;
  for (const event of history) {
    const before = streak;
    streak = followStreak(before, event);
    if (before && streak?.playerId === before.playerId) pieces.at(-1)!.push(event);
    else pieces.push([event]);
  }
  return pieces;
}

/** A linha do histórico para uma sequência. Null se for um passo só: ele tem a frase dele. */
export function describeStreak(piece: readonly GameEvent[], { players, ruleset }: EventScene): EventLine | null {
  const summary = summarize(piece, ruleset.economy);
  if (!summary || summary.steps < 2) return null;
  const { playerId, deed, places, amount, isIncome } = summary;
  const total = amount === null ? '' : isIncome ? ` e recebeu ${formatMoney(amount)}` : `, por ${formatMoney(amount)}`;
  return { actorId: playerId, text: `${players[playerId]?.name ?? 'Alguém'} ${deed}${total}.${places ? ` ${places}.` : ''}`, tone: 'neutral' };
}
