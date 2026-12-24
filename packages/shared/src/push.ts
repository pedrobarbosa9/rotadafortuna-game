import { z } from './zod';

/** O que um aviso fora da tela pode dizer. O texto mora no navegador: pela rede só vai uma destas palavras. */
export type NoticeKind = 'TURN' | 'TRADE' | 'AUCTION' | 'SOON' | 'OVER';

/** Aparelhos por pessoa e sala. */
export const MAX_PUSH_TARGETS = 3;

/**
 * Serviços de push dos navegadores (Chrome e Edge no Android, Firefox, Edge no Windows, Safari). O servidor faz pedidos
 * ao endereço que o navegador informa: aceitar qualquer um deixaria alguém usá-lo para bater em máquinas da rede interna.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];

export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const isPlain = url.protocol === 'https:' && url.port === '' && url.username === '' && url.password === '';
  return isPlain && PUSH_HOSTS.some((host) => host.test(url.hostname));
}

const base64Url = (length: number): z.ZodString => z.string().length(length).regex(/^[A-Za-z0-9_-]+$/);

/** Inscrição de um navegador. As chaves cifram o aviso: nem o serviço de push consegue lê-lo. */
export const pushTargetSchema = z.strictObject({
  endpoint: z.string().max(1_000).refine(isPushEndpoint, 'Este navegador usa um serviço de avisos que não conhecemos.'),
  /** Um ponto da curva P-256 (65 bytes) e um segredo de 16 bytes. */
  p256dh: base64Url(87),
  auth: base64Url(22),
});
export type PushTarget = z.infer<typeof pushTargetSchema>;
