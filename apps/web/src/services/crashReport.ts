import { CRASH_LIMITS, type CrashReport } from '@rota/shared';
import { getState } from './store';

/** Um erro que se repete a cada quadro não vira uma enxurrada de avisos. */
const MAX_REPORTS = 3;
const reported = new Set<string>();

/** O código da sala é o convite, e o texto de um erro pode citar o endereço da página. */
function withoutRoom(text: string): string {
  const code = getState().session?.code;
  const clean = text.replace(/(\/sala\/)[\w-]+/gi, '$1[oculto]');
  return code ? clean.replaceAll(new RegExp(code, 'gi'), '[oculto]') : clean;
}

/**
 * Conta ao servidor que algo quebrou nesta tela. Sem isto ninguém fica sabendo: o erro morreria no aparelho de
 * quem joga. Vai só o erro, sem apelido, sala ou token, e nada acontece se não der para enviar.
 */
export function reportCrash(error: unknown): void {
  const { message, stack = '' } = error instanceof Error ? error : new Error(String(error));
  if (reported.has(message) || reported.size >= MAX_REPORTS) return;
  reported.add(message);
  const report: CrashReport = {
    message: withoutRoom(message).slice(0, CRASH_LIMITS.message),
    stack: withoutRoom(stack).slice(0, CRASH_LIMITS.stack),
  };
  fetch('/api/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    // Segue viagem mesmo se a pessoa recarregar logo em seguida.
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * O que `CrashScreen` não vê: erros em cliques, temporizadores e promessas não apagam a tela, mas deixam um botão
 * que não faz nada. Extensões do navegador também caem aqui, e não são problema nosso.
 */
export function watchCrashes(): void {
  const isOurs = (error: unknown): boolean => error instanceof Error && Boolean(error.stack?.includes(window.location.origin));
  window.addEventListener('error', ({ error }) => {
    if (isOurs(error)) reportCrash(error);
  });
  window.addEventListener('unhandledrejection', ({ reason }) => {
    if (isOurs(reason)) reportCrash(reason);
  });
}
