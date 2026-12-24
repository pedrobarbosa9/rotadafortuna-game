import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, crashReportSchema } from '@rota/shared';
import express, { type RequestHandler } from 'express';
import type { ServerConfig } from '../config';
import { logError } from '../services/log';
import type { Metrics } from '../services/metrics';
import { clientAddress } from './address';
import { isOriginAllowed } from './origin';
import { KeyedRateLimiter, TokenBucket } from './rateLimit';

/** O maior aviso (`CRASH_LIMITS`) com folga para acentos e quebras de linha, que ocupam mais no JSON. */
const MAX_BODY_BYTES = 4 * 1024;

/** Quem escreve isto é o navegador: em uma linha só, e sem comandos de terminal, não dá para forjar outro registro. */
const inOneLine = (text: string): string => text.replace(/\s*\p{Cc}+\s*/gu, ' | ').trim();

const ROOM_CODE = new RegExp(`\\b[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}\\b`, 'g');

/**
 * O texto de um erro pode citar o endereço da página, e o código que está nele é o convite. Apaga o que vem depois
 * de "/sala/", as consultas dos endereços e qualquer palavra com cara de código: apagar uma a mais não faz falta.
 * Tokens e hashes o próprio log já apaga.
 */
const withoutRoom = (text: string): string =>
  text
    .replace(/(\/sala\/)[\w-]+/gi, '$1[oculto]')
    .replace(/(https?:\/\/[^\s?#)]*)[?#][^\s)]*/gi, '$1')
    .replace(ROOM_CODE, '[oculto]');

/**
 * Registra no log que uma tela quebrou. A rota é pública e só escreve no log, então o cuidado é para ninguém
 * enchê-lo: um limite por endereço e outro para o servidor inteiro. Quem passa deles recebe 429 e nada é escrito.
 */
export function clientErrors(config: ServerConfig, metrics: Metrics): { handlers: RequestHandler[]; sweep(): void } {
  const factor = config.rateLimitFactor;
  const byAddress = new KeyedRateLimiter(3 * factor, (1 / 60) * factor);
  const total = new TokenBucket(30 * factor, (1 / 60) * factor);

  const guard: RequestHandler = (request, response, next) => {
    if (!isOriginAllowed(request, config.allowedOrigins)) return void response.sendStatus(403);
    const address = clientAddress(request.headers, request.socket.remoteAddress, config.trustProxy);
    if (!byAddress.take(address) || !total.take()) return void response.sendStatus(429);
    next();
  };
  const record: RequestHandler = (request, response) => {
    const report = crashReportSchema.safeParse(request.body);
    if (!report.success) return void response.sendStatus(400);
    metrics.clientErrors.inc();
    const { message, stack } = report.data;
    // O Chrome repete a mensagem no começo da pilha; o Safari, não.
    logError('tela', withoutRoom(inOneLine(stack.includes(message) ? stack : `${message}\n${stack}`)));
    response.sendStatus(204);
  };
  return { handlers: [guard, express.json({ limit: MAX_BODY_BYTES }), record], sweep: () => byAddress.sweep() };
}
