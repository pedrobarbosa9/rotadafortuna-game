/**
 * Simula partidas completas entre bots e resume o equilíbrio econômico.
 * Uso: npm run simulate -- [partidas por configuração]
 */
import { PAWNS, PLAYER_COLORS, formatMoney, type GameState, type RulesetId } from '@rota/shared';
import { RULESETS, applyAction, createGame } from '../src';
import { chooseBotMove, seededRng } from '../src/testing';

const GAMES = Number(process.argv[2] ?? 200);
const MAX_TURNS = 3_000;
/** Ritmo estimado de uma partida humana, para converter turnos em minutos. */
const SECONDS_PER_TURN = 25;

interface Sample {
  state: GameState;
  seatOfWinner: number | null;
}

function simulate(seed: number, players: number, ruleset: RulesetId): Sample {
  const rng = seededRng(seed);
  let { state } = createGame(
    {
      id: `sim-${seed}`,
      ruleset: RULESETS[ruleset],
      timeLimitMs: null,
      players: Array.from({ length: players }, (_, i) => ({
        id: `p${i}`,
        name: `P${i}`,
        color: PLAYER_COLORS[i]!,
        pawn: PAWNS[i]!,
      })),
    },
    { rng, now: 0 },
  );
  while (state.phase !== 'GAME_OVER' && state.turn < MAX_TURNS) {
    const { playerId, action } = chooseBotMove(state, rng);
    state = applyAction(state, playerId, action, { rng, now: 0 }).state;
  }
  return { state, seatOfWinner: state.result ? state.order.indexOf(state.result.winnerId) : null };
}

const quantile = (sorted: number[], q: number): number => sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
const percent = (part: number, whole: number): string => `${((100 * part) / Math.max(1, whole)).toFixed(0)}%`;

for (const ruleset of ['tradicional', 'leilao'] as const) {
  console.log(`\n${RULESETS[ruleset].name}, ${GAMES} partidas por linha`);
  for (const players of [2, 3, 4, 5, 6]) {
    const samples = Array.from({ length: GAMES }, (_, i) => simulate(i * 7 + players, players, ruleset));
    const finished = samples.filter((sample) => sample.seatOfWinner !== null);
    const turns = finished.map(({ state }) => state.turn).sort((a, b) => a - b);
    const median = quantile(turns, 0.5);
    const seats = Array.from({ length: players }, (_, seat) =>
      percent(finished.filter((sample) => sample.seatOfWinner === seat).length, finished.length),
    );
    const issued = samples.filter(({ state }) => state.bank.issued > 0).length;
    const winnerCash = finished.map(({ state }) => state.result!.standings[0]!.netWorth).sort((a, b) => a - b);
    console.log(
      [
        `${players} jogadores`,
        `terminam ${percent(finished.length, GAMES)}`,
        `turnos p10/p50/p90 ${quantile(turns, 0.1)}/${median}/${quantile(turns, 0.9)}`,
        `~${Math.round((median * SECONDS_PER_TURN) / 60)} min`,
        `vitórias por assento ${seats.join(' ')}`,
        `patrimônio final ${formatMoney(quantile(winnerCash, 0.5))}`,
        `banco emitiu em ${issued}`,
      ].join(' | '),
    );
  }
}
