/**
 * Simula partidas completas entre bots e resume o equilíbrio econômico. As partidas são divididas entre os núcleos
 * da máquina, e a mesma semente dá sempre a mesma partida: o resultado não depende de quantos núcleos há.
 *
 * Uso: npm run simulate -- [partidas por linha] [opções]
 *   --preset rapida     só um conjunto de regras (padrão: todos)
 *   --players 4         só uma quantidade de jogadores (padrão: de 2 a 6)
 *   --timed             com a duração de cada conjunto, em vez de até restar um
 *   --minutes 30        com esta duração
 *   --pace 10           segundos por turno, como em uma mesa cheia de bots (o normal é 25)
 *   --goal 200          com a meta de patrimônio, em porcentagem do dinheiro inicial
 *   --rules '{"salary":120000}'  troca valores do conjunto, para experimentar antes de mudar
 *   --without op-bolao  sem uma carta, para medir o peso dela (ou "all": uma linha para cada carta)
 *   --json              resultado para outro programa ler
 */
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { GOAL_PERCENT_OPTIONS, PAWNS, PLAYER_COLORS, formatMoney, tableRulesSchema, type GameState, type RoomSettings, type TableRules } from '@rota/shared';
import { CARDS, PRESETS, applyAction, applySystemAction, createGame, createRuleset, worthGoalOf, type Preset } from '../src';
import { chooseBotMove, seededRng } from '../src/testing';

const MAX_TURNS = 3_000;
/** Ritmo estimado de uma partida entre pessoas, para converter turnos em minutos. */
const USUAL_PACE = 25;
const MINUTE_MS = 60_000;
/** Partidas por entrega a um núcleo: poucas para a fila andar, muitas para a conversa não pesar. */
const BATCH = 25;

interface Table {
  preset: Preset['id'];
  changes: Partial<TableRules>;
  players: number;
  minutes: number | null;
  /** Segundos por turno. */
  pace: number;
  goalPercent: RoomSettings['goalPercent'];
  withoutCard: string | null;
}

interface Sample {
  turns: number;
  /** Lugar de quem venceu na ordem de jogada. Null se a partida empacou. */
  winnerSeat: number | null;
  winnerWorth: number;
  hasIssued: boolean;
  bankrupt: number;
  freeTitles: number;
  /** Turno da primeira construção, ou null se ninguém construiu. */
  firstBuilding: number | null;
  trades: number;
}

interface Batch extends Table {
  line: number;
  seeds: number[];
}

function simulate(seed: number, { preset, changes, players, minutes, pace, goalPercent, withoutCard }: Table): Sample {
  const rng = seededRng(seed);
  const rules = { ...PRESETS.find(({ id }) => id === preset)!.rules, ...changes };
  let { state } = createGame(
    {
      id: `sim-${seed}`,
      ruleset: createRuleset(rules),
      timeLimitMs: minutes === null ? null : minutes * MINUTE_MS,
      worthGoal: worthGoalOf({ goalPercent, rules }),
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! })),
    },
    { rng, now: 0 },
  );
  // Só aqui: o servidor recusaria um baralho incompleto.
  for (const deck of Object.values(state.decks)) deck.draw = deck.draw.filter((id) => id !== withoutCard);
  let firstBuilding: number | null = null;
  let trades = 0;
  while (state.phase !== 'GAME_OVER' && state.turn < MAX_TURNS) {
    const now = state.turn * pace * 1_000;
    if (minutes !== null && now >= minutes * MINUTE_MS) {
      state = applySystemAction(state, { type: 'TIME_UP' }, { rng, now }).state;
      break;
    }
    const { playerId, action } = chooseBotMove(state, rng, now);
    state = applyAction(state, playerId, action, { rng, now }).state;
    if (action.type === 'BUILD') firstBuilding ??= state.turn;
    if (action.type === 'ACCEPT_TRADE') trades += 1;
  }
  return { ...summarize(state), firstBuilding, trades };
}

function summarize(state: GameState): Omit<Sample, 'firstBuilding' | 'trades'> {
  const { result, turn, order, players, bank, properties } = state;
  return {
    turns: turn,
    winnerSeat: result && order.indexOf(result.winnerId),
    winnerWorth: result?.standings[0]!.netWorth ?? 0,
    hasIssued: bank.issued > 0,
    bankrupt: Object.values(players).filter(({ status }) => status === 'BANKRUPT').length,
    freeTitles: Object.values(properties).filter(({ ownerId }) => ownerId === null).length,
  };
}

function readOptions(): { games: number; json: boolean; tables: Table[] } {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      preset: { type: 'string' },
      players: { type: 'string' },
      rules: { type: 'string' },
      minutes: { type: 'string' },
      goal: { type: 'string' },
      pace: { type: 'string' },
      without: { type: 'string' },
      timed: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
    },
  });
  const presets = PRESETS.filter(({ id }) => !values.preset || id === values.preset);
  const counts = values.players ? [Number(values.players)] : [2, 3, 4, 5, 6];
  const cards = values.without === 'all' ? [null, ...CARDS.map(({ id }) => id)] : [values.without ?? null];
  if (presets.length === 0) throw new Error(`Não há o conjunto "${values.preset}". Use: ${PRESETS.map(({ id }) => id).join(', ')}.`);
  if (cards.some((id) => id !== null && !CARDS.some((card) => card.id === id))) throw new Error(`Não há a carta "${values.without}".`);
  const goalPercent = GOAL_PERCENT_OPTIONS.find((percent) => percent === Number(values.goal)) ?? null;
  if (values.goal && goalPercent === null) throw new Error(`Não há a meta "${values.goal}". Use: ${GOAL_PERCENT_OPTIONS.join(', ')}.`);
  const pace = Number(values.pace ?? USUAL_PACE);
  if (!(pace > 0)) throw new Error(`Ritmo inválido: "${values.pace}". Use os segundos de cada turno.`);
  const changes = tableRulesSchema.partial().parse(JSON.parse(values.rules ?? '{}'));
  const tables = presets.flatMap((preset) =>
    cards.flatMap((withoutCard) =>
      counts.map((players): Table => {
        const minutes = values.minutes ? Number(values.minutes) : values.timed ? preset.timeLimitMinutes : null;
        return { preset: preset.id, changes, players, minutes, pace, goalPercent, withoutCard };
      }),
    ),
  );
  return { games: Number(positionals[0] ?? 200), json: values.json, tables };
}

/** Entrega os lotes aos núcleos e devolve as partidas de cada linha, na ordem das sementes. */
async function runAll(tables: Table[], games: number): Promise<Sample[][]> {
  const batches = tables.flatMap((table, line) =>
    Array.from({ length: Math.ceil(games / BATCH) }, (_, b): Batch => {
      const indexes = Array.from({ length: Math.min(BATCH, games - b * BATCH) }, (_, i) => b * BATCH + i);
      return { ...table, line, seeds: indexes.map((i) => i * 7 + table.players) };
    }),
  );
  const results = batches.map((): Sample[] => []);
  // Sobra um quarto da máquina para quem estiver usando.
  const size = Math.min(batches.length, Math.max(1, Math.floor(availableParallelism() * 0.75)));
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, () => {
      const worker = new Worker(new URL(import.meta.url), { execArgv: process.execArgv, argv: process.argv.slice(2) });
      return new Promise<void>((resolve, reject) => {
        let current = -1;
        const give = (): void => {
          if (next >= batches.length) return void worker.terminate().then(() => resolve());
          current = next++;
          worker.postMessage(batches[current]);
        };
        worker.on('message', (samples: Sample[]) => {
          results[current] = samples;
          give();
        });
        worker.on('error', reject);
        give();
      });
    }),
  );
  return tables.map((_, line) => batches.flatMap((batch, i) => (batch.line === line ? results[i]! : [])));
}

const quantile = (values: number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
};
const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const share = (part: number, whole: number): number => (100 * part) / Math.max(1, whole);

function report(table: Table, samples: Sample[]) {
  const finished = samples.filter(({ winnerSeat }) => winnerSeat !== null);
  const turns = finished.map((sample) => sample.turns);
  return {
    ...table,
    games: samples.length,
    finishedPercent: share(finished.length, samples.length),
    turns: { p10: quantile(turns, 0.1), p50: quantile(turns, 0.5), p90: quantile(turns, 0.9) },
    minutesEstimate: Math.round((quantile(turns, 0.5) * table.pace) / 60),
    /** Porcentagem de vitórias de cada lugar, com a margem de 95%. */
    seats: Array.from({ length: table.players }, (_, seat) => {
      const percent = share(finished.filter(({ winnerSeat }) => winnerSeat === seat).length, finished.length);
      return { percent, margin: 1.96 * Math.sqrt((percent * (100 - percent)) / Math.max(1, finished.length)) };
    }),
    winnerWorth: quantile(finished.map(({ winnerWorth }) => winnerWorth), 0.5),
    bankIssuedPercent: share(samples.filter(({ hasIssued }) => hasIssued).length, samples.length),
    bankruptcies: mean(finished.map(({ bankrupt }) => bankrupt)),
    freeTitles: mean(finished.map(({ freeTitles }) => freeTitles)),
    trades: mean(finished.map((sample) => sample.trades)),
    firstBuilding: quantile(finished.flatMap((sample) => sample.firstBuilding ?? []), 0.5),
    unbuiltPercent: share(finished.filter((sample) => sample.firstBuilding === null).length, finished.length),
  };
}

function print(line: ReturnType<typeof report>): void {
  const margin = Math.max(...line.seats.map((seat) => seat.margin));
  console.log(
    [
      `${line.players} jogadores${line.withoutCard ? `, sem ${line.withoutCard}` : ''}`,
      `terminam ${line.finishedPercent.toFixed(0)}%`,
      `turnos p10/p50/p90 ${line.turns.p10}/${line.turns.p50}/${line.turns.p90}`,
      `~${line.minutesEstimate} min`,
      `vitórias por assento ${line.seats.map(({ percent }) => `${percent.toFixed(0)}%`).join(' ')} (±${margin.toFixed(1)})`,
      `patrimônio do vencedor ${formatMoney(line.winnerWorth)}`,
      `trocas ${line.trades.toFixed(1)}`,
      `1ª construção ${line.firstBuilding}`,
      `sem construção ${line.unbuiltPercent.toFixed(0)}%`,
      `falências ${line.bankruptcies.toFixed(1)}`,
      `livres ${line.freeTitles.toFixed(1)}`,
      `banco emitiu em ${line.bankIssuedPercent.toFixed(0)}%`,
    ].join(' | '),
  );
}

if (isMainThread) {
  const { games, json, tables } = readOptions();
  const lines = (await runAll(tables, games)).map((samples, i) => report(tables[i]!, samples));
  if (json) console.log(JSON.stringify(lines, null, 2));
  else {
    let title = '';
    for (const line of lines) {
      const changed = Object.keys(line.changes).length > 0 ? ` com ${JSON.stringify(line.changes)}` : '';
      const heading = `${PRESETS.find(({ id }) => id === line.preset)!.name}${changed}, ${line.minutes === null ? 'até restar um' : `${line.minutes} min`}, ${games} partidas por linha`;
      if (heading !== title) console.log(`\n${heading}`);
      title = heading;
      print(line);
    }
  }
} else {
  parentPort!.on('message', ({ seeds, ...table }: Batch) => parentPort!.postMessage(seeds.map((seed) => simulate(seed, table))));
}
