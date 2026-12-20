import { RuleError } from '@rota/game-engine';
import type { AckError, ErrorCode } from '@rota/shared';
import { ZodError } from 'zod';
import { logError, type LogContext } from './log';

/** Recusa esperada, com mensagem pronta para o jogador. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export function toAckError(error: unknown, context: LogContext = {}): AckError {
  if (error instanceof AppError) return { code: error.code, message: error.message };
  if (error instanceof RuleError) return { code: 'RULE', message: error.message };
  if (error instanceof ZodError) {
    const custom = error.issues.find((issue) => issue.code !== 'unrecognized_keys' && issue.message.endsWith('.'));
    return { code: 'INVALID_PAYLOAD', message: custom?.message ?? 'Os dados enviados não são válidos.' };
  }
  // Detalhes internos ficam no log do servidor, nunca na tela do jogador.
  logError('erro interno', error, context);
  return { code: 'INTERNAL', message: 'Algo falhou no servidor. Tente de novo em instantes.' };
}
