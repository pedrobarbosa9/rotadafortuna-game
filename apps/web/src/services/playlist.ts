import { hasReachedGoal, netWorth, timeLeft } from '@rota/game-engine';
import type { GameView } from '@rota/shared';

/** Cada pasta de `assets/musicas` é um clima. */
export type Mood = 'espera' | 'mesa' | 'final';

/** Uma vaga por música: dois minutos e um respiro. Sem ele, uma partida de uma hora viraria um elevador. */
export const SLOT_MS = 140_000;
const LAST_MINUTES_MS = 5 * 60_000;
const NEAR_GOAL = 0.85;

/** O clima da próxima música. A que está tocando nunca é cortada por causa dele. */
export function moodOf(game: GameView | null, now: number): Mood {
  if (!game || game.phase === 'GAME_OVER') return 'espera';
  return isFinalStretch(game, now) ? 'final' : 'mesa';
}

/** Faltam poucos minutos, alguém está perto da meta, ou a mesa de três ou mais virou um duelo. */
function isFinalStretch(game: GameView, now: number): boolean {
  const { clock, worthGoal } = game;
  if (clock && timeLeft(clock, now) <= LAST_MINUTES_MS) return true;
  const active = Object.values(game.players).filter(({ status }) => status === 'ACTIVE');
  if (worthGoal !== null && active.some(({ id }) => hasReachedGoal(game, id) || netWorth(game, id) >= worthGoal * NEAR_GOAL)) return true;
  return active.length === 2 && Object.keys(game.players).length > 2;
}

/** Um número que depende só do texto: todos os aparelhos da mesa precisam chegar ao mesmo. */
function hash(text: string): number {
  let value = 2_166_136_261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16_777_619);
  // O último passo espalha os textos que só diferem no fim.
  value = Math.imul(value ^ (value >>> 15), 2_246_822_507);
  return (value ^ (value >>> 13)) >>> 0;
}

/**
 * A vaga de agora, contada de quando a sala abriu: quem a cria ouve a primeira música do começo, e não o meio de uma nem
 * o silêncio entre duas. O relógio do aparelho pode estar uns instantes atrás do servidor, e não há vaga antes da primeira.
 */
export const slotAt = (now: number, openedAt: number): number => Math.max(0, Math.floor((now - openedAt) / SLOT_MS));

/**
 * A música de uma vaga. Sai da sala e da hora do servidor, sem ninguém avisar ninguém: seis aparelhos na mesma sala
 * tocam a mesma, no mesmo ponto. Cada sala tem a sua ordem, e todas tocam uma vez antes de alguma repetir.
 */
export function trackAt(tracks: readonly string[], seed: string, slot: number): string {
  const order = tracks.map((track) => ({ track, weight: hash(`${seed}:${track}`) })).sort((a, b) => a.weight - b.weight);
  return order[slot % order.length]!.track;
}
