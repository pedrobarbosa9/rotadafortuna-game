import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { RequestHandler } from 'express';
import type { Metrics } from '../services/metrics';

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
/** Qualquer um deles diz que o pedido passou por um intermediário. */
const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'via', 'cf-connecting-ip', 'cf-ray'];

/**
 * O endereço de quem conecta não basta: o nginx e o Cloudflare Tunnel rodam nesta máquina, e por eles a internet
 * inteira chega de 127.0.0.1. Por isso o pedido também não pode trazer marca de intermediário nem outro nome de site.
 */
function isFromThisMachine({ headers, socket }: IncomingMessage): boolean {
  return (
    LOOPBACK.test(socket.remoteAddress ?? '') &&
    LOCAL_HOST.test(headers.host ?? '') &&
    PROXY_HEADERS.every((name) => headers[name] === undefined)
  );
}

const digest = (text: string): Buffer => createHash('sha256').update(text).digest();

/**
 * Sem token configurado, só responde a esta máquina. Com token, exige-o de todos. Quem não pode ver recebe o mesmo
 * 404 de um endereço que não existe.
 */
export function metricsRoute(metrics: Metrics, token: string | null): RequestHandler {
  const expected = token && digest(`Bearer ${token}`);
  return async (request, response) => {
    const isAllowed = expected ? timingSafeEqual(digest(request.headers.authorization ?? ''), expected) : isFromThisMachine(request);
    response.set('Cache-Control', 'no-store');
    if (!isAllowed) return void response.status(404).type('text/plain').send('Não encontrado');
    response.type(metrics.contentType).send(await metrics.render());
  };
}
