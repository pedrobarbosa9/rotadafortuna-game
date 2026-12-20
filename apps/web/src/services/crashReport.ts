import { CRASH_LIMITS, type CrashReport } from '@rota/shared';

/**
 * Conta ao servidor que a tela quebrou. Sem isto ninguém fica sabendo: o erro morreria no aparelho de quem
 * joga. Vai só o erro, sem apelido, sala ou token, e nada acontece se não der para enviar.
 */
export function reportCrash(error: unknown): void {
  const { message, stack = '' } = error instanceof Error ? error : new Error(String(error));
  const report: CrashReport = {
    message: message.slice(0, CRASH_LIMITS.message),
    stack: stack.slice(0, CRASH_LIMITS.stack),
  };
  fetch('/api/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    // Segue viagem mesmo se a pessoa recarregar logo em seguida.
    keepalive: true,
  }).catch(() => undefined);
}
