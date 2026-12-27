import { actingPlayerId } from '@rota/game-engine';
import type { GameEvent, GameView, MoneyReason, PlayerId } from '@rota/shared';
import { isAtTable, isOn, liveAudio, wakeAudio, watchAudio } from './audio';
import { hushMusic } from './music';

/** Um arquivo com este nome em `assets/sons` toma o lugar do som feito na hora. */
export const SOUNDS = [
  'dados', 'vez', 'leilao', 'divida', 'compra', 'recebe', 'paga', 'obra', 'carta', 'detencao', 'proposta', 'troca', 'festa', 'vitoria', 'fim',
] as const;
export type Sound = (typeof SOUNDS)[number];

/** O que soa quando a mesa passa de um estado para o outro. Um som só: o que mais pede atenção. */
export function soundAfter(before: GameView | null, after: GameView, myId: PlayerId): Sound | null {
  if (after.auction && !before?.auction) return 'leilao';
  if (actingPlayerId(after) !== myId) return null;
  if (after.phase === 'DEBT_RESOLUTION' && before?.phase !== 'DEBT_RESOLUTION') return 'divida';
  return before && actingPlayerId(before) === myId ? null : 'vez';
}

/**
 * O som de um acontecimento, ou null para o que passa em silêncio. Só soa o que pede atenção: o dinheiro dos outros seria
 * um caixa sem parar.
 */
export function soundOf(event: GameEvent, myId: PlayerId): Sound | null {
  switch (event.type) {
    case 'DICE_ROLLED':
      return 'dados';
    case 'PROPERTY_BOUGHT':
    case 'AUCTION_WON':
      return 'compra';
    case 'MONEY':
      if (event.to === myId && RECEIVED.has(event.reason)) return 'recebe';
      return event.from === myId && LOST.has(event.reason) ? 'paga' : null;
    case 'BUILT':
      return 'obra';
    case 'CARD_DRAWN':
      return 'carta';
    case 'JAILED':
      return 'detencao';
    case 'TRADE_PROPOSED':
      return event.trade.toId === myId ? 'proposta' : null;
    case 'TRADE_ACCEPTED':
      return 'troca';
    case 'PARTY_STARTED':
      return 'festa';
    case 'GAME_OVER':
      return event.result.winnerId === myId ? 'vitoria' : 'fim';
    default:
      return null;
  }
}

const RECEIVED: ReadonlySet<MoneyReason> = new Set<MoneyReason>(['RENT', 'SALARY', 'BONUS', 'SQUARE_PRIZE', 'CARD']);
const LOST: ReadonlySet<MoneyReason> = new Set<MoneyReason>(['RENT', 'TAX', 'CARD', 'BAIL']);

const FILES = import.meta.glob<string>('../assets/sons/*.mp3', { eager: true, query: '?url', import: 'default' });
const fileOf = (sound: Sound): string | undefined => FILES[`../assets/sons/${sound}.mp3`];
/** Com bots rápidos, o mesmo acontecimento se repete várias vezes por segundo, e viraria uma metralhadora. */
const SAME_SOUND_MS = 350;
/** Outra pessoa ergue seis casas em seguida: o martelo conta isso uma vez. As minhas respondem a cada toque. */
const SAME_WORKS_MS = 4_000;

/** Frequência em Hz, início e duração em segundos. É o que toca enquanto não há um arquivo gravado, ou se ele não chegar. */
type Note = [frequency: number, start: number, length: number];
const TUNES: Record<Exclude<Sound, 'dados'>, Note[]> = {
  vez: [
    [660, 0, 0.12],
    [880, 0.12, 0.2],
  ],
  leilao: [
    [523, 0, 0.09],
    [523, 0.13, 0.09],
    [784, 0.26, 0.22],
  ],
  divida: [
    [330, 0, 0.18],
    [247, 0.2, 0.3],
  ],
  compra: [
    [784, 0, 0.07],
    [1_175, 0.07, 0.16],
  ],
  recebe: [
    [988, 0, 0.06],
    [1_319, 0.06, 0.2],
  ],
  paga: [
    [440, 0, 0.09],
    [349, 0.09, 0.16],
  ],
  obra: [
    [196, 0, 0.05],
    [196, 0.14, 0.05],
    [262, 0.28, 0.09],
  ],
  carta: [
    [587, 0, 0.05],
    [698, 0.05, 0.1],
  ],
  detencao: [
    [165, 0, 0.12],
    [123, 0.12, 0.35],
  ],
  // Termina no alto, como uma pergunta.
  proposta: [
    [587, 0, 0.08],
    [587, 0.11, 0.08],
    [880, 0.24, 0.24],
  ],
  troca: [
    [523, 0, 0.09],
    [659, 0.09, 0.09],
    [523, 0.18, 0.16],
  ],
  // Três toques e uma batida grave.
  festa: [
    [392, 0, 0.05],
    [392, 0.13, 0.05],
    [392, 0.26, 0.05],
    [131, 0.42, 0.3],
  ],
  vitoria: [
    [523, 0, 0.12],
    [659, 0.13, 0.12],
    [784, 0.26, 0.12],
    [1_047, 0.39, 0.5],
  ],
  fim: [
    [523, 0, 0.16],
    [440, 0.18, 0.16],
    [349, 0.36, 0.4],
  ],
};
const VOLUME = 0.16;
/** Batidas de cada dado na mesa, em segundos. */
const KNOCKS = [0, 0.07, 0.17, 0.24, 0.36, 0.5];

const ready = new Map<Sound, AudioBuffer>();
let loading: Promise<void> | null = null;
const lastAsked = new Map<Sound, number>();

/** Os que interrompem a pessoa: a música sai da frente. */
const CALLS: ReadonlySet<Sound> = new Set<Sound>(['vez', 'divida', 'leilao', 'proposta', 'vitoria', 'fim']);

/**
 * Um exemplo para quem acabou de ligar o som. Espera os arquivos, para ser o mesmo que tocará na partida, e a saída
 * acordar: ela descansa quando nada toca, e o que se pede antes disso se perde.
 */
export async function sampleSound(sound: Sound): Promise<void> {
  const audio = wakeAudio();
  if (!audio) return;
  await Promise.all([(loading ??= loadFiles(audio)), audio.resume().catch(() => undefined)]);
  playSound(sound);
}

/** Só para quem ligou o som, uma vez por página. O que falhar fica com o som feito na hora, ou em silêncio. */
async function loadFiles(audio: AudioContext): Promise<void> {
  await Promise.all(
    SOUNDS.map(async (sound) => {
      const file = fileOf(sound);
      if (!file) return;
      try {
        const response = await fetch(file);
        if (response.ok) ready.set(sound, await audio.decodeAudioData(await response.arrayBuffer()));
      } catch {
        // Sem rede ou sem suporte ao formato: um enfeite que falta não é um problema a contar a ninguém.
      }
    }),
  );
}

export function playEvent(event: GameEvent, myId: PlayerId): void {
  playSound(soundOf(event, myId), event.type === 'BUILT' && event.playerId !== myId ? SAME_WORKS_MS : SAME_SOUND_MS);
}

export function playSound(sound: Sound | null, quietMs = SAME_SOUND_MS): void {
  // Sem liberação, nada fica na fila: um som atrasado confundiria mais do que ajudaria.
  const audio = liveAudio();
  if (!sound || !audio || !isOn('sound')) return;
  const now = performance.now();
  const isRepeat = now - (lastAsked.get(sound) ?? -Infinity) < quietMs;
  // Conta também o que ficou em silêncio: uma sequência longa soa no começo, e não de tempos em tempos.
  lastAsked.set(sound, now);
  if (isRepeat) return;
  if (CALLS.has(sound)) hushMusic();
  const recorded = ready.get(sound);
  if (recorded) {
    const source = audio.createBufferSource();
    source.buffer = recorded;
    source.connect(audio.destination);
    source.start();
  } else if (sound === 'dados') KNOCKS.forEach((start, i) => knock(audio, start, i));
  else for (const note of TUNES[sound]) ring(audio, note);
}

function ring(audio: AudioContext, [frequency, start, length]: Note): void {
  const from = audio.currentTime + start;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = 'triangle';
  tone.frequency.value = frequency;
  volume.gain.setValueAtTime(0, from);
  volume.gain.linearRampToValueAtTime(VOLUME, from + 0.015);
  volume.gain.exponentialRampToValueAtTime(0.001, from + length);
  tone.connect(volume).connect(audio.destination);
  tone.start(from);
  tone.stop(from + length);
}

function knock(audio: AudioContext, start: number, index: number): void {
  const from = audio.currentTime + start;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = 'square';
  // Sem sorteio: cada batida um pouco mais grave que a anterior já soa como dado rolando.
  tone.frequency.setValueAtTime(420 - index * 38, from);
  tone.frequency.exponentialRampToValueAtTime(90, from + 0.04);
  volume.gain.setValueAtTime(VOLUME * 0.5 * (1 - index / 9), from);
  volume.gain.exponentialRampToValueAtTime(0.001, from + 0.05);
  tone.connect(volume).connect(audio.destination);
  tone.start(from);
  tone.stop(from + 0.06);
}

/** Os arquivos só são buscados por quem está à mesa com o som ligado. */
export function watchSound(): void {
  watchAudio(() => {
    const audio = isAtTable() && isOn('sound') ? liveAudio() : null;
    if (audio) loading ??= loadFiles(audio);
  });
}
