import { useSyncExternalStore } from 'react';
import { isAtTable, isOn, liveAudio, watchAudio } from './audio';
import { SLOT_MS, moodOf, slotAt, trackAt, type Mood } from './playlist';
import { getState, subscribe } from './store';

const FILES = import.meta.glob<string>('../assets/musicas/*/*.mp3', { eager: true, query: '?url', import: 'default' });
/** Por clima, o nome do arquivo sem a extensão. */
const TRACKS: Record<Mood, string[]> = { espera: [], mesa: [], final: [] };
for (const path of Object.keys(FILES)) {
  const [mood, file] = path.split('/').slice(-2) as [Mood, string];
  TRACKS[mood].push(file.replace('.mp3', ''));
}
export const TRACK_NAMES: Record<string, string> = {
  baiao: 'Baião',
  bossa: 'Bossa nova',
  choro: 'Choro',
  ciranda: 'Ciranda',
  gafieira: 'Samba de gafieira',
  guitarrada: 'Guitarrada',
  ijexa: 'Ijexá',
  maxixe: 'Maxixe',
  milonga: 'Milonga',
  'partido-alto': 'Partido-alto',
  'samba-cancao': 'Samba-canção',
  'samba-jazz': 'Samba-jazz',
  toada: 'Toada',
  valsa: 'Valsa',
  violao: 'Violão',
  xote: 'Xote',
};

/** Metade dos 48 mil de costume: música de fundo quase não tem agudos, e decodificada ela ocupa metade da memória. */
const SAMPLE_RATE = 24_000;
/** Os arquivos estão em -27 LUFS. Daqui sai a uns -30, metade do volume percebido de um vídeo comum. */
const VOLUME = 0.7;
const FADE_S = 1.2;
/** Baixada um pouco antes da hora, para todos começarem juntos. */
const EARLY_MS = 12_000;
/** Pegar a música nos últimos segundos seria ouvir só o fim dela. */
const SHORTEST_S = 8;
/** A mais longa tem dois minutos: depois disto, nem vale baixar. */
const LATEST_MS = 112_000;

interface Playing {
  track: string;
  source: AudioBufferSourceNode;
  volume: GainNode;
}
let playing: Playing | null = null;
/** A vaga que já está cuidada: tocando, baixando ou em silêncio até a próxima. */
let slot: number | null = null;
/** Trocado a cada início e a cada parada. A mesma vaga pode recomeçar com o arquivo ainda a caminho, e só o último pedido toca. */
let epoch = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

const serverNow = (): number => Date.now() + getState().clockOffset;
/** O que dá a ordem das músicas e de onde se conta a primeira. */
interface Program {
  seed: string;
  openedAt: number;
}
/** O programa é da sala. Antes de entrar nela, cada aparelho tocaria uma coisa. */
const program = (): Program | null => {
  const { room, local } = getState();
  if (room) return { seed: room.code, openedAt: room.openedAt };
  // Sozinho, a hora entra na ordem: sem ela, toda lição abriria com a mesma música.
  return local && { seed: `${local.kind}:${local.openedAt}`, openedAt: local.openedAt };
};

export const hasMusic = (): boolean => TRACKS.mesa.length > 0;

// --- O que está tocando, para a tela -------------------------------------------------

const listeners = new Set<() => void>();
function setPlaying(next: Playing | null): void {
  playing = next;
  listeners.forEach((listener) => listener());
}
const watchPlaying = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
/** O nome da música que está soando, ou null no intervalo entre duas. */
export const useTrackName = (): string | null => useSyncExternalStore(watchPlaying, () => playing && (TRACK_NAMES[playing.track] ?? null));

// --- Tocar -----------------------------------------------------------------------------

async function decode(url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Música: ${response.status}`);
  return new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(await response.arrayBuffer());
}

function stop(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  slot = null;
  epoch += 1;
  if (!playing) return;
  const { source, volume } = playing;
  setPlaying(null);
  const { currentTime } = volume.context;
  volume.gain.cancelScheduledValues(currentTime);
  volume.gain.setTargetAtTime(0, currentTime, 0.1);
  source.stop(currentTime + 0.5);
}

/** Cuida de uma vaga: escolhe a música pelo clima daquela hora, busca e começa no ponto em que os outros estão. */
async function play(own: number, order: Program): Promise<void> {
  slot = own;
  const mine = ++epoch;
  const start = order.openedAt + own * SLOT_MS;
  timer = setTimeout(() => void play(own + 1, order), start + SLOT_MS - EARLY_MS - serverNow());
  if (serverNow() - start > LATEST_MS) return;
  const { game, local } = getState();
  const mood = local?.kind === 'lesson' ? 'espera' : moodOf(game, Math.max(start, serverNow()));
  const track = trackAt(TRACKS[mood], order.seed, own);
  try {
    const buffer = await decode(FILES[`../assets/musicas/${mood}/${track}.mp3`]!);
    const audio = liveAudio();
    // Enquanto baixava, alguém silenciou, saiu ou a vaga passou.
    if (epoch !== mine || !audio) return;
    const late = (serverNow() - start) / 1_000;
    if (buffer.duration - late < SHORTEST_S) return;
    const source = audio.createBufferSource();
    const volume = audio.createGain();
    source.buffer = buffer;
    source.connect(volume).connect(audio.destination);
    const from = audio.currentTime + Math.max(0, -late);
    volume.gain.setValueAtTime(0, from);
    volume.gain.linearRampToValueAtTime(VOLUME, from + FADE_S);
    source.start(from, Math.max(0, late));
    const started = { track, source, volume };
    // Solta a música decodificada assim que acaba: são uns 20 MB.
    source.addEventListener('ended', () => {
      volume.disconnect();
      if (playing === started) setPlaying(null);
    });
    setPlaying(started);
  } catch {
    // Sem rede ou sem suporte: fica em silêncio, e a próxima vaga tenta de novo.
  }
}

function sync(): void {
  const order = program();
  if (order === null || !hasMusic() || !isOn('music') || !isAtTable() || !liveAudio()) stop();
  else if (slot === null) void play(slotAt(serverNow(), order.openedAt), order);
}

/** Abaixa a música por um instante, para um aviso que é para a pessoa passar por cima dela. */
export function hushMusic(): void {
  if (!playing) return;
  const { gain, context } = playing.volume;
  gain.setTargetAtTime(VOLUME * 0.35, context.currentTime, 0.05);
  gain.setTargetAtTime(VOLUME, context.currentTime + 1, 0.4);
}

export function watchMusic(): void {
  watchAudio(sync);
  let known = program()?.seed;
  subscribe(() => {
    if (program()?.seed === known) return;
    known = program()?.seed;
    // De uma sala direto para outra: a ordem de lá é outra.
    stop();
    sync();
  });
}
