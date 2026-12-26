import { GROUPS, ownsGroup } from '@rota/game-engine';
import { formatMoney, type GameView, type PlayerState, type Standing } from '@rota/shared';

/** Como a partida acabou para quem está neste aparelho, e o que já havia antes dela. */
interface Finish {
  game: GameView;
  me: PlayerState;
  standing: Standing;
  /** Contando esta. */
  totals: { games: number; wins: number };
}

export interface Achievement {
  id: string;
  name: string;
  how: string;
  isDone: (finish: Finish) => boolean;
}

const RICH = 5_000_000;
const LANDLORD = 2_000_000;
/** Sem isto, encerrar por acordo no primeiro turno já valeria por não ter feito nada. */
const REAL_LAPS = 5;
const hasWon = ({ standing }: Finish): boolean => standing.place === 1;

/**
 * Do mais fácil ao mais difícil. Todas se conferem pelo fim da partida, sem guardar nada durante ela. O `id` fica gravado
 * no aparelho das pessoas: pode ganhar outro nome na tela, mas não muda.
 */
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'primeira-vitoria', name: 'Primeira vitória', how: 'Vença uma partida.', isDone: hasWon },
  { id: 'pe-na-estrada', name: 'Milhas acumuladas', how: 'Dê 15 voltas no tabuleiro em uma partida.', isDone: ({ me }) => me.stats.laps >= 15 },
  { id: 'negociador', name: 'Lábia', how: 'Feche 3 trocas em uma partida.', isDone: ({ me }) => me.stats.trades >= 3 },
  { id: 'conglomerado', name: 'Conglomerado', how: 'Termine com 4 empresas.', isDone: ({ standing }) => standing.companies >= 4 },
  { id: 'rede-hoteleira', name: 'Rede hoteleira', how: 'Termine com 3 hotéis.', isDone: ({ standing }) => standing.hotels >= 3 },
  {
    id: 'senhorio',
    name: 'Renda passiva',
    how: `Receba ${formatMoney(LANDLORD)} de aluguel em uma partida.`,
    isDone: ({ me }) => me.stats.rentReceived >= LANDLORD,
  },
  {
    id: 'ficha-limpa',
    name: 'Ficha limpa',
    how: `Dê ${REAL_LAPS} voltas e vença sem ir para a detenção.`,
    isDone: (finish) => hasWon(finish) && finish.me.stats.laps >= REAL_LAPS && finish.me.stats.timesJailed === 0,
  },
  { id: 'cinco-vitorias', name: 'Mão boa', how: 'Vença 5 partidas.', isDone: ({ totals }) => totals.wins >= 5 },
  {
    id: 'atlas',
    name: 'Atlas do Brasil',
    how: 'Termine com 3 grupos completos.',
    isDone: ({ game, me }) => GROUPS.filter(({ id }) => ownsGroup(game, me.id, id)).length >= 3,
  },
  {
    id: 'mesa-cheia',
    name: 'Mesa cheia',
    how: 'Vença uma partida de 6 jogadores.',
    isDone: (finish) => hasWon(finish) && finish.game.order.length === 6,
  },
  { id: 'magnata', name: 'Magnata', how: `Termine com ${formatMoney(RICH)} de patrimônio.`, isDone: ({ standing }) => standing.netWorth >= RICH },
  { id: 'veterano', name: 'Da casa', how: 'Jogue 25 partidas até o fim.', isDone: ({ totals }) => totals.games >= 25 },
  {
    id: 'sem-tijolo',
    name: 'Sem um tijolo',
    how: `Dê ${REAL_LAPS} voltas e vença sem construir nada.`,
    isDone: (finish) => hasWon(finish) && finish.me.stats.laps >= REAL_LAPS && finish.me.stats.buildings === 0,
  },
];
