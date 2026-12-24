import { BRAND } from '@rota/shared';
import { tabStore } from './storage';
import { getState, toast } from './store';

/** O programa pelo qual esta aba já recarregou. */
const KEY = `${BRAND.storagePrefix}:recarregada`;
const FREE_CHECK_MS = 2_000;

/** O programa que uma página carrega. O nome dele traz um resumo do conteúdo: outro nome, outra versão. */
export const programOf = (html: string): string | null => /<script[^>]*\ssrc="(\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null;

/** Recarregar não pode apagar o que a pessoa está escrevendo, montando ou esperando, nem a lição e o replay. */
function isFree(): boolean {
  const { connection, local, requestsInFlight } = getState();
  if (connection !== 'online' || local || requestsInFlight > 0) return false;
  return document.querySelector('dialog[open]') === null && !document.activeElement?.matches('input, textarea, select');
}

let isRunning = false;

/**
 * Quem hospeda pode atualizar o jogo com a partida em curso, e uma página aberta continuaria com o programa antigo: ela
 * não conheceria uma jogada nova. A cada conexão, confere qual o servidor entrega agora e, se mudou, recarrega. O lugar
 * na mesa é retomado sozinho.
 */
export async function renewIfOutdated(): Promise<void> {
  const mine = document.querySelector('script[src^="/assets/"]')?.getAttribute('src');
  // No desenvolvimento quem atualiza a página é o Vite.
  if (!mine || isRunning) return;
  isRunning = true;
  try {
    const response = await fetch('/index.html', { cache: 'no-store' });
    const current = response.ok ? programOf(await response.text()) : null;
    if (!current) return;
    const triedFor = tabStore.get(KEY);
    if (current === mine) {
      if (triedFor === mine) toast('O jogo foi atualizado.', 'success');
      tabStore.remove(KEY);
      return;
    }
    // Já recarregou por ela e continua na antiga: algo no caminho guarda a página. Insistir seria um laço.
    if (triedFor === current) return toast('Há uma versão nova do jogo. Feche esta página e abra de novo.');
    while (!isFree()) await new Promise((done) => setTimeout(done, FREE_CHECK_MS));
    tabStore.set(KEY, current);
    // Sem onde guardar, o lugar na mesa só existe nesta página: recarregar tiraria a pessoa da partida. A senha de quem
    // assiste também não é guardada, e uma tela deixada na sala pararia no formulário.
    if (tabStore.hasUnsaved() || getState().watching?.password !== undefined) return;
    window.location.reload();
  } catch {
    // Sem rede de novo: a próxima conexão confere.
  } finally {
    isRunning = false;
  }
}
