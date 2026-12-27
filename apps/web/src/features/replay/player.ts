import { ReplayError } from '@rota/game-engine';
import type { Replay } from '@rota/shared';
import { REPLAY_PATH, navigate } from '../../hooks/useRoute';
import { openLocalTable } from '../../services/client';
import { present, presentNow, setPace } from '../../services/presenter';
import { getState, setState, subscribe, type ReplayStatus } from '../../services/store';
import { Tape } from './tape';

export const SPEEDS = [1, 2, 4] as const;
/** Entre uma jogada e a seguinte, para dar tempo de ver o que mudou. */
const PAUSE_MS = 700;
const HISTORY_SHOWN = 600;
/** Uma partida de horas passa pouco de 1 MB. */
const MAX_FILE_BYTES = 12_000_000;

let tape: Tape | null = null;
let source: Replay | null = null;
/** Trocado a cada pausa ou salto: a repetição que estava em curso para sozinha. */
let run = 0;
let backTo = '/';

export const returnPath = (): string => backTo;

const update = (change: Partial<ReplayStatus>): void => {
  const { replay } = getState();
  if (replay) setState({ replay: { ...replay, ...change } });
};

/** Prepara uma partida e a mostra desde o começo. */
export async function openReplay(replay: Replay, from: string): Promise<void> {
  const next = await Tape.record(replay);
  tape = next;
  source = replay;
  backTo = from;
  run += 1;
  setPace(1);
  openLocalTable({ kind: 'replay' });
  setState({ replay: { position: 0, last: next.last, turnStarts: next.turnStarts, worth: next.worthLines, isPlaying: false, speed: 1 } });
  show(0);
  navigate(REPLAY_PATH);
}

export async function openReplayFile(file: File): Promise<void> {
  if (file.size > MAX_FILE_BYTES) throw new ReplayError('Este arquivo é grande demais para ser um replay.');
  // Vem só agora: com o esquema chega a biblioteca de validação, que mais nada na página usa.
  const { RETIRED_RULE, replaySchema } = await import('@rota/shared/replay').catch(() => {
    throw new Error('Não deu para preparar a leitura do arquivo. Confira a internet, recarregue a página e tente de novo.');
  });
  const parsed = replaySchema.safeParse(parseJson(await file.text()));
  if (!parsed.success) {
    const isRetired = parsed.error.issues.some(({ message }) => message === RETIRED_RULE);
    throw new ReplayError(isRetired ? RETIRED_RULE : 'Este arquivo não é um replay, ou foi alterado.');
  }
  await openReplay(parsed.data, '/');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function saveReplayFile(): void {
  if (!source) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(source)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `rota-da-fortuna-${new Date(source.start.at).toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Vai direto a uma jogada, sem animar. */
function show(position: number): void {
  presentNow(tape!.stateAt(position), tape!.historyUntil(position, HISTORY_SHOWN));
  update({ position });
}

/** Encena a jogada seguinte. */
function advance(position: number): void {
  update({ position });
  present({ state: tape!.stateAt(position), events: tape!.eventsAt(position), highlights: null, idleAt: null, serverNow: 0 });
}

function sceneEnd(): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (getState().scene.busy) return;
      stop();
      resolve();
    };
    const stop = subscribe(check);
    check();
  });
}

const pauseFor = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export function pause(): void {
  run += 1;
  update({ isPlaying: false });
}

export async function play(): Promise<void> {
  const { replay } = getState();
  if (!replay || !tape) return;
  const own = ++run;
  if (replay.position === replay.last) show(0);
  update({ isPlaying: true });
  while (own === run && getState().replay) {
    await sceneEnd();
    const { position, last, speed } = getState().replay ?? replay;
    if (own !== run) return;
    if (position === last) break;
    advance(position + 1);
    await sceneEnd();
    await pauseFor(PAUSE_MS / speed);
  }
  if (own === run) update({ isPlaying: false });
}

export function seek(position: number): void {
  const { replay } = getState();
  if (!replay) return;
  const wasPlaying = replay.isPlaying;
  run += 1;
  show(Math.min(Math.max(position, 0), replay.last));
  if (wasPlaying) void play();
}

/** Uma jogada adiante, encenada; para trás, direto. */
export function stepBy(change: 1 | -1): void {
  const { replay, scene } = getState();
  if (!replay) return;
  pause();
  const target = replay.position + change;
  if (target < 0 || target > replay.last) return;
  if (change === 1 && !scene.busy) advance(target);
  else show(target);
}

/** Para trás, primeiro volta ao começo do turno em que se está. */
export function turnBy(change: 1 | -1): void {
  const { replay } = getState();
  if (!replay || !tape) return;
  const turn = tape.turnAt(replay.position);
  const start = tape.turnStarts[turn] ?? 0;
  if (change === 1) seek(tape.turnStarts[turn + 1] ?? replay.last);
  else seek(replay.position > start ? start : (tape.turnStarts[turn - 1] ?? 0));
}

export function setSpeed(speed: number): void {
  setPace(speed);
  update({ speed });
}

/** Ao deixar a tela: a mesa de verdade volta ao ritmo normal. */
export function closeReplay(): void {
  run += 1;
  tape = null;
  source = null;
  setPace(1);
}
