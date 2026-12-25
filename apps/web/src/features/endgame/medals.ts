import { formatMoney, type GameView, type PlayerId, type PlayerState } from '@rota/shared';

export interface Medal {
  name: string;
  /** O número que a deu, para ninguém precisar acreditar. */
  why: string;
}

interface Feat {
  name: string;
  value: (stats: PlayerState['stats']) => number;
  why: (value: number) => string;
  /** Menos que isto não é um feito: uma volta ou uma troca todo mundo faz. */
  least: number;
}

const count = (value: number, one: string, many: string): string => `${value} ${value === 1 ? one : many}`;

const FEATS: readonly Feat[] = [
  { name: 'Cobrança em dia', value: ({ rentReceived }) => rentReceived, why: (value) => `recebeu ${formatMoney(value)} de aluguel`, least: 1 },
  { name: 'Mestre de obras', value: ({ buildings }) => buildings, why: (value) => count(value, 'construção', 'construções'), least: 3 },
  { name: 'Bom de conversa', value: ({ trades }) => trades, why: (value) => count(value, 'troca fechada', 'trocas fechadas'), least: 2 },
  { name: 'Dono de tudo um pouco', value: ({ purchases }) => purchases, why: (value) => count(value, 'título comprado', 'títulos comprados'), least: 3 },
  { name: 'Pé na estrada', value: ({ laps }) => laps, why: (value) => count(value, 'volta no tabuleiro', 'voltas no tabuleiro'), least: 3 },
  { name: 'Hóspede da detenção', value: ({ timesJailed }) => timesJailed, why: (value) => count(value, 'visita forçada', 'visitas forçadas'), least: 2 },
  { name: 'Melhor inquilino', value: ({ rentPaid }) => rentPaid, why: (value) => `pagou ${formatMoney(value)} de aluguel`, least: 1 },
];

/**
 * Uma medalha para cada pessoa, pelo que ela fez mais do que todas as outras. Quem lidera em várias coisas fica com aquela em
 * que fez a maior parte do que a mesa inteira fez. Um empate não é de ninguém, e quem não liderou nada ganha a de ter jogado: todos
 * saem da mesa com algo a contar.
 */
export function medalsOf({ players }: Pick<GameView, 'players'>): Record<PlayerId, Medal> {
  const seats = Object.values(players);
  const best = new Map<PlayerId, Medal & { part: number }>();
  for (const { name, value, why, least } of FEATS) {
    const ranked = seats.map(({ id, stats }) => ({ id, value: value(stats) })).sort((a, b) => b.value - a.value);
    const [first, second] = ranked;
    if (!first || first.value < least || first.value === second?.value) continue;
    const part = first.value / ranked.reduce((sum, item) => sum + item.value, 0);
    const current = best.get(first.id);
    if (!current || part > current.part) best.set(first.id, { name, why: why(first.value), part });
  }
  return Object.fromEntries(
    seats.map(({ id, stats }) => {
      const { name, why } = best.get(id) ?? { name: 'Espírito esportivo', why: stats.laps > 0 ? count(stats.laps, 'volta no tabuleiro', 'voltas no tabuleiro') : 'ficou até o fim' };
      return [id, { name, why }];
    }),
  );
}
