import { inspect } from 'node:util';

export type LogFormat = 'text' | 'json';

/** O que ajuda a achar a partida afetada. Nunca dados de quem joga, e nunca o conteúdo da mensagem. */
export interface LogContext {
  /** Identificação interna da sala, e nunca o código: ele é o convite, e um log costuma ser mostrado a outras pessoas. */
  room?: string | undefined;
  game?: string | undefined;
  /** Evento do protocolo que estava sendo atendido. */
  event?: string | undefined;
  /** Apelidos que o erro pode citar. Nunca são escritos: servem para apagá-los do texto. */
  names?: readonly string[] | undefined;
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

const escapeRegExp = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

/**
 * Troca cada apelido pela posição dele na lista. O Prisma também copia apelidos para a mensagem de erro, e um padrão
 * genérico não os reconheceria: só dá para apagar o que se sabe que está em jogo. Troca palavras inteiras, para um
 * apelido curto não comer pedaços de outras.
 */
function withoutNames(text: string, names: readonly string[] = []): string {
  const labels = new Map<string, string>();
  names.forEach((name, i) => {
    // Dentro de um JSON o apelido pode aparecer com aspas e barras escapadas.
    for (const form of [name, JSON.stringify(name).slice(1, -1)]) if (form && !labels.has(form)) labels.set(form, `[jogador ${i + 1}]`);
  });
  if (labels.size === 0) return text;
  const forms = [...labels.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  return text.replace(pattern, (name) => labels.get(name)!);
}

export function formatLog(format: LogFormat, entry: LogEntry, now = new Date()): string {
  const { level, area, room, game, event, names } = entry;
  const message = withoutNames(entry.message, names);
  const detail = entry.detail === undefined ? undefined : withoutNames(entry.detail, names);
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
