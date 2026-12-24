import type { NoticeKind, PushTarget } from '@rota/shared';
import { WebPushError, sendNotification } from 'web-push';

export interface PushKeys {
  publicKey: string;
  privateKey: string;
  /** Um `mailto:` ou `https:` por onde o serviço de push acha quem mantém o servidor. */
  subject: string;
}

export type PushOutcome = 'SENT' | 'GONE';

/** Entrega um aviso ao navegador de alguém. Os testes trocam por um que só anota. */
export interface PushSender {
  readonly publicKey: string;
  send(target: PushTarget, kind: NoticeKind): Promise<PushOutcome>;
}

const SEND_TIMEOUT_MS = 5_000;

/** Por quanto tempo o aviso ainda serve, se o aparelho estiver desligado. Um leilão termina em segundos. */
const LIFE_SECONDS: Record<NoticeKind, number> = { TURN: 600, TRADE: 600, AUCTION: 20, SOON: 25, OVER: 86_400 };

/** O endereço não está mais em uso: a pessoa desligou os avisos ou limpou o navegador. */
const GONE = new Set([404, 410]);

export function webPushSender({ publicKey, privateKey, subject }: PushKeys): PushSender {
  return {
    publicKey,
    async send({ endpoint, p256dh, auth }, kind) {
      const status = await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ kind }), {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: LIFE_SECONDS[kind],
        urgency: kind === 'OVER' ? 'normal' : 'high',
        // Um aviso novo toma o lugar do que ainda não foi entregue: só o último diz como a mesa está.
        topic: 'mesa',
        timeout: SEND_TIMEOUT_MS,
      }).then(
        (response) => response.statusCode,
        // O erro da biblioteca leva o endereço da pessoa, que não pode ir para o log: dele fica só o número.
        (error: unknown) => (error instanceof WebPushError ? error.statusCode : null),
      );
      if (status === null) throw new Error('O serviço de push não respondeu.');
      if (GONE.has(status)) return 'GONE';
      if (status > 299) throw new Error(`O serviço de push respondeu ${status}.`);
      return 'SENT';
    },
  };
}
