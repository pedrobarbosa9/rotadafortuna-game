import { routeOf, watchRoute } from '../hooks/useRoute';
import { getPreferences, watchPreferences } from './preferences';

/**
 * A saída de áudio da página, uma só para os efeitos e a música. Não é um tocador comum (`<audio>`) de propósito: no
 * celular ele pausaria a música de outro aplicativo e poria um controle de mídia na tela de bloqueio.
 */
let context: AudioContext | null = null;

/** Na sala, na mesa, na lição e no replay. Na tela inicial ninguém está jogando ainda, e nada é baixado. */
export const isAtTable = (): boolean => routeOf(window.location.hash.slice(1)).page !== 'home';

export function isOn(kind: 'sound' | 'music'): boolean {
  const preferences = getPreferences();
  return preferences[kind] && !preferences.muted;
}

/** O áudio pronto para tocar, ou null: desligado, página escondida ou navegador à espera do primeiro toque. */
export const liveAudio = (): AudioContext | null => (context?.state === 'running' && !document.hidden ? context : null);

/** Liga a saída, se alguém for usá-la. O navegador só a libera depois de um toque, então cada toque tenta de novo. */
export function wakeAudio(): AudioContext | null {
  if (typeof AudioContext === 'undefined' || document.hidden || !(isOn('sound') || isOn('music'))) return null;
  if (!context) {
    // iPhone: respeita a chave de silencioso e toca junto com outros aplicativos.
    const { audioSession } = navigator as { audioSession?: { type: string } };
    if (audioSession) audioSession.type = 'ambient';
    context = new AudioContext();
    context.addEventListener('statechange', () => listeners.forEach((listener) => listener()));
  }
  if (context.state !== 'running') void context.resume().catch(() => undefined);
  return context;
}

const isNeeded = (): boolean => !document.hidden && isAtTable() && (isOn('sound') || isOn('music'));
/** O bastante para o último som acabar de sumir. */
const LAST_SOUND_MS = 4_000;
let rest: ReturnType<typeof setTimeout> | null = null;

/** Uma saída ligada em silêncio continua gastando bateria. Descansa quando ninguém vai usá-la. */
function restAudio(): void {
  if (rest !== null) clearTimeout(rest);
  rest = null;
  if (!context || isNeeded()) return;
  // Escondida, já: o navegador pode parar o relógio da página antes de ele tocar.
  if (document.hidden) void context.suspend().catch(() => undefined);
  else rest = setTimeout(() => void (isNeeded() || context?.suspend().catch(() => undefined)), LAST_SOUND_MS);
}

const listeners = new Set<() => void>();

/** Avisa sempre que algo que decide o que toca pode ter mudado: preferência, tela, página à vista, liberação. */
export function watchAudio(listener: () => void): void {
  listeners.add(listener);
  if (listeners.size > 1) return;
  const update = (): void => {
    if (isAtTable()) wakeAudio();
    listeners.forEach((each) => each());
    restAudio();
  };
  // No toque, o navegador só considera um gesto quando o dedo sai da tela: `pointerdown` não bastaria.
  for (const gesture of ['click', 'keydown'] as const) {
    document.addEventListener(gesture, () => {
      if (context?.state !== 'running') update();
    });
  }
  document.addEventListener('visibilitychange', update);
  watchRoute(update);
  watchPreferences(update);
}
