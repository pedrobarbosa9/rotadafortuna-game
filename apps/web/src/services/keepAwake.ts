import { getPreferences, watchPreferences } from './preferences';
import { getState, subscribe } from './store';

/** Mesa parada há mais que isto: ninguém está jogando, e a bateria vale mais. Um toque ou uma jogada recomeça a conta. */
const LONGEST_QUIET_MS = 10 * 60_000;
/** O sistema pode negar, por exemplo com pouca bateria. Insistir a cada acontecimento não mudaria a resposta. */
const RETRY_MS = 60_000;

let lock: WakeLockSentinel | null = null;
let isAsking = false;
let refusedAt = -Infinity;
let lastSignAt = 0;

/** Um computador não corta a conexão ao apagar a tela, e ali quem decide sobre ela é o sistema. */
export const canKeepAwake = (): boolean => 'wakeLock' in navigator && window.matchMedia('(pointer: coarse)').matches;

/** Só para quem joga, com a partida em curso e a página à vista. */
function isWanted(): boolean {
  const { session, game, local, connection } = getState();
  if (!getPreferences().keepAwake || !session || local || !game || connection === 'replaced') return false;
  if (game.phase === 'GAME_OVER' || game.players[session.playerId]?.status !== 'ACTIVE') return false;
  return document.visibilityState === 'visible' && Date.now() - lastSignAt < LONGEST_QUIET_MS;
}

async function sync(): Promise<void> {
  if (isAsking) return;
  if (!isWanted()) {
    const held = lock;
    lock = null;
    await held?.release().catch(() => undefined);
    return;
  }
  // O próprio sistema solta quando a página sai da frente.
  if ((lock && !lock.released) || Date.now() - refusedAt < RETRY_MS) return;
  isAsking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch {
    refusedAt = Date.now();
  } finally {
    isAsking = false;
  }
  // A partida pode ter acabado enquanto o sistema respondia.
  if (lock && !isWanted()) void sync();
}

/**
 * Mantém a tela acesa durante a partida. Esperar a vez leva minutos, e com a tela apagada o celular corta a conexão: a
 * cada volta a mesa veria a pessoa cair, e ela perderia o que aconteceu. Só existe em `https` e em `localhost`.
 */
export function watchKeepAwake(): void {
  if (!canKeepAwake()) return;
  let version: number | undefined;
  const noteSign = (): void => {
    lastSignAt = Date.now();
    void sync();
  };
  subscribe(() => {
    const { game } = getState();
    if (game?.version !== version) {
      version = game?.version;
      lastSignAt = Date.now();
    }
    void sync();
  });
  watchPreferences(() => void sync());
  document.addEventListener('pointerdown', noteSign);
  document.addEventListener('visibilitychange', noteSign);
  setInterval(() => void sync(), RETRY_MS);
}
