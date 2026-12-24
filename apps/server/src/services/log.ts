import { inspect } from 'node:util';

export type LogFormat = 'text' | 'json';

/** O que ajuda a achar a partida afetada. Nunca dados de quem joga, e nunca o conteúdo da mensagem. */
export interface LogContext {
  /** Identificação interna da sala, e nunca o código: ele é o convite, e um log costuma ser mostrado a outras pessoas. */
  room?: string | undefined;
  game?: string | undefined;
  /** Evento do protocolo que estava sendo atendido. */
  event?: string | undefined;
}

interface LogEntry extends LogContext {
  level: 'info' | 'error';
  /** De onde vem. "erro interno" é defeito de verdade e merece alerta. */
  area: string;
  message: string;
  /** Erro completo, com pilha e causa. */
  detail?: string;
}

/**
 * Token de reconexão (43 caracteres em base64url) e o hash dele (64 em hexadecimal). O Prisma copia os dados
 * gravados para dentro da mensagem de alguns erros, então não basta o nosso código não os registrar. Nada
 * legítimo do log é uma sequência tão longa sem ponto, barra ou espaço.
 */
const SECRETS = /[\w-]{43,}/g;
const redact = (text: string): string => text.replace(SECRETS, '[oculto]');

export function formatLog(format: LogFormat, entry: LogEntry, now = new Date()): string {
  const { level, area, message, detail, room, game, event } = entry;
  if (format === 'json') return redact(JSON.stringify({ time: now.toISOString(), level, area, message, room, game, event, detail }));
  if (level === 'info') return redact(message);
  const where = [room && `sala ${room}`, game && `partida ${game}`, event].filter(Boolean).join(', ');
  return redact(`[${area}]${where ? ` (${where})` : ''} ${detail ?? message}`);
}

let format: LogFormat = 'text';

export function setLogFormat(value: LogFormat): void {
  format = value;
}

export function logInfo(message: string): void {
  console.log(formatLog(format, { level: 'info', area: 'servidor', message }));
}

export function logError(area: string, error: unknown, context: LogContext = {}): void {
  const entry = error instanceof Error ? { message: error.message, detail: inspect(error) } : { message: String(error) };
  console.error(formatLog(format, { level: 'error', area, ...entry, ...context }));
}
