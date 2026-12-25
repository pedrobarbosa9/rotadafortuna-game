import { BRAND, type PushTarget } from '@rota/shared';
import { roomPath } from '../hooks/useRoute';
import { fetchPushKey, sendLooking, subscribePush, unsubscribePush } from './client';
import { getPreferences, setPreferences } from './preferences';
import { getState, subscribe } from './store';

/**
 * Avisos fora da tela. A permissão só é pedida por um clique em "Avisar quando for minha vez", nunca sozinha. O texto do
 * aviso mora no service worker; daqui o servidor recebe o endereço que o navegador criou e se a pessoa está olhando.
 */

/** Por que os avisos não estão disponíveis aqui, em texto para a pessoa. Null = dá para ligar. */
export async function noticesProblem(): Promise<string | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return window.isSecureContext
      ? 'Este navegador não oferece avisos. No iPhone, primeiro adicione o jogo à tela de início.'
      : 'Avisos só funcionam pelo endereço https do jogo, e não pelo endereço da rede local.';
  }
  if (Notification.permission === 'denied') return 'Você bloqueou os avisos deste endereço. Para ligar, mude a permissão nas configurações do navegador.';
  if (!(await navigator.serviceWorker.getRegistration())) return 'Os avisos ainda estão sendo preparados. Recarregue a página e tente de novo.';
  if ((await fetchPushKey()) === null) return 'Este servidor não envia avisos.';
  return null;
}

function targetOf(subscription: PushSubscription): PushTarget {
  const { endpoint, keys } = subscription.toJSON();
  // Quem confere é o servidor.
  return { endpoint: endpoint ?? '', p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' };
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const binary = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function subscribeHere(): Promise<void> {
  const key = await fetchPushKey();
  if (key === null) return;
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(key) };
  const subscription = await pushManager.subscribe(options).catch(async (error: unknown) => {
    // Inscrição feita com outra chave, de antes de o servidor trocar a dele.
    const old = await pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  });
  await subscribePush(targetOf(subscription));
}

/** Só a partir de um clique. Devolve o que impediu, ou null se os avisos ficaram ligados. */
export async function turnNoticesOn(): Promise<string | null> {
  const problem = await noticesProblem();
  if (problem) return problem;
  if ((await Notification.requestPermission()) !== 'granted') return 'Sem a permissão do navegador, não há como avisar.';
  try {
    await subscribeHere();
  } catch {
    return 'O navegador não conseguiu ligar os avisos. Tente de novo mais tarde.';
  }
  setPreferences({ notices: true });
  return null;
}

export async function turnNoticesOff(): Promise<void> {
  setPreferences({ notices: false });
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  const { endpoint } = subscription;
  // Desfazer no navegador já basta para nada mais chegar. O pedido ao servidor só limpa o que ele guardou.
  await subscription.unsubscribe();
  if (getState().session) await unsubscribePush(endpoint).catch(() => undefined);
}

const isLooking = (): boolean => document.visibilityState === 'visible' && document.hasFocus();

/** Anota a sala neste aparelho, para o clique no aviso abrir nela sem o código ter passado pelo servidor de avisos. */
async function noteRoom(code: string): Promise<void> {
  const notes = await caches.open('anotacoes');
  await notes.put('/__ultima-sala', new Response(roomPath(code)));
}

/** Conta ao servidor se a pessoa está olhando, e renova a inscrição a cada lugar novo em uma sala. */
export function watchNotices(): void {
  let seatId: string | null = null;
  let told: boolean | null = null;
  const tell = (): void => {
    const { session, connection } = getState();
    if (!session || connection !== 'online') {
      told = null;
      return;
    }
    const looking = isLooking();
    // Ao conectar, o servidor já supõe que sim.
    if (looking === (told ?? true)) return;
    told = looking;
    sendLooking(looking).catch(() => (told = null));
  };
  for (const event of ['focus', 'blur', 'pageshow']) window.addEventListener(event, tell);
  document.addEventListener('visibilitychange', tell);
  subscribe(() => {
    const { session, connection } = getState();
    tell();
    if (!session) {
      seatId = null;
      return;
    }
    if (connection !== 'online' || seatId === session.playerId || !getPreferences().notices) return;
    seatId = session.playerId;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    noteRoom(session.code).catch(() => undefined);
    subscribeHere().catch(() => (seatId = null));
  });
}

/** Guarda a interface para abrir sem rede e recebe os avisos. Só na versão compilada: em desenvolvimento atrapalharia. */
export function registerWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch((error: unknown) => console.warn(`${BRAND.name}: sem modo sem rede.`, error));
}
