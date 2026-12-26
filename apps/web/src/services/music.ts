import { routeOf, watchRoute } from '../hooks/useRoute';
import { getPreferences, watchPreferences } from './preferences';

const TRACKS = Object.values(import.meta.glob<string>('../assets/musicas/*.mp3', { eager: true, query: '?url', import: 'default' }));
/** Um respiro entre uma música e outra. Sem ele, uma partida de uma hora vira um elevador. */
const PAUSE_MS = 20_000;

let player: HTMLAudioElement | null = null;
/** Cada partida começa por uma diferente. */
let current = TRACKS.length > 0 ? Date.now() % TRACKS.length : 0;
let pause: ReturnType<typeof setTimeout> | null = null;

/** Sem arquivo, a opção nem aparece. */
export const hasMusic = (): boolean => TRACKS.length > 0;

/** Na sala e na mesa, com a página à vista. Na tela inicial, ninguém está jogando ainda. */
const isWanted = (): boolean =>
  getPreferences().music && routeOf(window.location.hash.slice(1)).page !== 'home' && document.visibilityState === 'visible';

function next(): void {
  current = (current + 1) % TRACKS.length;
  if (player) player.src = TRACKS[current]!;
  sync();
}

/**
 * Um elemento de áudio, e não a música inteira decodificada: ela ocuparia dezenas de megabytes no celular. Só é criado,
 * e só baixa algo, depois que alguém liga a música.
 */
function sync(): void {
  if (!isWanted()) {
    player?.pause();
    return;
  }
  if (pause !== null || !hasMusic()) return;
  if (!player) {
    player = new Audio();
    // Trocar de música não baixa nada enquanto ninguém mandar tocar.
    player.preload = 'none';
    player.src = TRACKS[current]!;
    player.addEventListener('ended', () => {
      pause = setTimeout(() => {
        pause = null;
        next();
      }, PAUSE_MS);
    });
  }
  // O navegador recusa antes do primeiro toque na página. O toque seguinte tenta de novo.
  if (player.paused) void player.play().catch(() => undefined);
}

export function watchMusic(): void {
  if (!hasMusic()) return;
  watchRoute(sync);
  watchPreferences(sync);
  document.addEventListener('pointerdown', sync);
  document.addEventListener('visibilitychange', sync);
}
