import type { ErrorRequestHandler, RequestHandler } from 'express';
import { logError } from '../services/log';

const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  // O React escreve posições e cores em atributos style.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  // Todo formulário é tratado pela página. Um que alguém conseguisse injetar não teria para onde enviar.
  "form-action 'none'",
];

const PLAIN_HOST = /^([\w.-]+|\[[\da-f:.]+\])(:\d{1,5})?$/i;

/**
 * A página só fala com quem a entregou. Os endereços de WebSocket são ditos por extenso porque nem todo navegador os
 * inclui em 'self'; liberar `ws:` inteiro deixaria um código injetado mandar dados a qualquer lugar.
 */
function policyFor(host = ''): string {
  const sockets = PLAIN_HOST.test(host) ? ` ws://${host} wss://${host}` : '';
  return [...POLICY, `connect-src 'self'${sockets}`].join('; ');
}

/** Endereços que levam o convite. Os links de hoje o põem depois do "#", que nem chega aqui; os antigos ainda abrem. */
const INVITE_PATH = /^\/(sala|entrar)(\/|$)/i;

export const securityHeaders: RequestHandler = (request, response, next) => {
  response.set({
    'Content-Security-Policy': policyFor(request.headers.host),
    'X-Content-Type-Options': 'nosniff',
    // O código da sala está na URL: não vai em pedido nenhum, nem para o próprio servidor ou o proxy registrarem.
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    // Outro site não consegue abrir o jogo em uma janela que ele controle, nem usar os arquivos daqui.
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (INVITE_PATH.test(request.path)) response.set('X-Robots-Tag', 'noindex');
  next();
};

export const robots: RequestHandler = (_request, response) =>
  void response.type('text/plain').send('User-agent: *\nDisallow: /sala/\nDisallow: /entrar\n');

const HALF_YEAR_MS = 180 * 24 * 3_600_000;

/**
 * Por onde avisar de uma falha de segurança (RFC 9116). Só existe se quem hospeda escolher um contato: publicar um
 * endereço de alguém não pode ser um padrão. A validade é renovada enquanto o servidor estiver no ar.
 */
export const securityContact =
  (contact: string | null): RequestHandler =>
  (_request, response) => {
    response.type('text/plain');
    if (!contact) return void response.status(404).send('Não encontrado');
    const expires = new Date(Date.now() + HALF_YEAR_MS).toISOString();
    response.send(`Contact: ${contact}\nExpires: ${expires}\nPreferred-Languages: pt, en\n`);
  };

/** Sem isto o Express responde em inglês e troca a política de segurança pela dele. */
export const unknownAddress: RequestHandler = (_request, response) => void response.status(404).type('text/plain').send('Não encontrado');

/** Sem isto o Express devolve a pilha de erro ao navegador fora do modo de produção. */
export const plainErrors: ErrorRequestHandler = (error: { status?: number }, _request, response, _next) => {
  const status = error.status ?? 500;
  if (status >= 500) logError('http', error);
  response.status(status).type('text/plain').send(status === 404 ? 'Não encontrado' : 'Erro no servidor');
};
