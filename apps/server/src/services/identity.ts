import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@rota/shared';
import type { Rng } from '@rota/game-engine';

export const newId = (): string => randomUUID();

/** 256 bits aleatórios. Só o dono recebe; o servidor guarda apenas o hash. */
export const newToken = (): string => randomBytes(32).toString('base64url');

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export function newRoomCode(): string {
  return Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('');
}

/** Aleatoriedade criptográfica para dados, ordem de jogada e baralhos. */
export const cryptoRng: Rng = { int: (maxExclusive) => randomInt(maxExclusive) };
