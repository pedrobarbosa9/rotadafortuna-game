import { actingPlayerId } from '@rota/game-engine';
import type { GameEvent, GameView, PlayerId } from '@rota/shared';
import { getPreferences } from './preferences';

export type Sound = 'dados' | 'vez' | 'leilao' | 'divida';

/** O que soa quando a mesa passa de um estado para o outro. Um som só: o que mais pede atenção. */
export function soundAfter(before: GameView | null, after: GameView, myId: PlayerId): Sound | null {
  if (after.auction && !before?.auction) return 'leilao';
  if (actingPlayerId(after) !== myId) return null;
  if (after.phase === 'DEBT_RESOLUTION' && before?.phase !== 'DEBT_RESOLUTION') return 'divida';
  return before && actingPlayerId(before) === myId ? null : 'vez';
}

export const soundOf = (event: GameEvent): Sound | null => (event.type === 'DICE_ROLLED' ? 'dados' : null);

/** Frequência em Hz, início e duração em segundos. Feitos na hora: não há arquivo a baixar nem licença a cuidar. */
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
};
const VOLUME = 0.16;
/** Batidas de cada dado na mesa, em segundos. */
const KNOCKS = [0, 0.07, 0.17, 0.24, 0.36, 0.5];

let context: AudioContext | null = null;

/** O navegador só libera som depois de um toque da pessoa. Cada toque com o som ligado tenta de novo. */
export function wakeSound(): void {
  if (!getPreferences().sound || typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume().catch(() => undefined);
}

export function playSound(sound: Sound | null): void {
  // Sem liberação, nada fica na fila: um som atrasado confundiria mais do que ajudaria.
  if (!sound || !getPreferences().sound || context?.state !== 'running' || document.hidden) return;
  if (sound === 'dados') KNOCKS.forEach((start, i) => knock(context!, start, i));
  else for (const note of TUNES[sound]) ring(context!, note);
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

export function watchSound(): void {
  document.addEventListener('pointerdown', wakeSound);
  document.addEventListener('keydown', wakeSound);
}
