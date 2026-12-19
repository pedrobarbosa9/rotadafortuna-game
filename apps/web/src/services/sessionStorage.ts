import { BRAND } from '@rota/shared';
import type { LocalSession } from './store';

const roomKey = (code: string): string => `${BRAND.storagePrefix}:sala:${code}`;
const NAME_KEY = `${BRAND.storagePrefix}:apelido`;

function read(storage: Storage, key: string): LocalSession | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as LocalSession) : null;
  } catch {
    return null;
  }
}

/**
 * A sessão fica em dois lugares. O da aba sobrevive ao F5 e permite jogar com pessoas
 * diferentes em abas diferentes; o do navegador permite voltar depois de fechar tudo.
 */
export function saveSession(session: LocalSession): void {
  const raw = JSON.stringify(session);
  sessionStorage.setItem(roomKey(session.code), raw);
  localStorage.setItem(roomKey(session.code), raw);
  localStorage.setItem(NAME_KEY, session.name);
}

export const tabSession = (code: string): LocalSession | null => read(sessionStorage, roomKey(code));
export const savedSession = (code: string): LocalSession | null => read(localStorage, roomKey(code));

export function forgetSession(code: string): void {
  const own = tabSession(code);
  sessionStorage.removeItem(roomKey(code));
  if (!own || savedSession(code)?.token === own.token) localStorage.removeItem(roomKey(code));
}

export const lastName = (): string => localStorage.getItem(NAME_KEY) ?? '';
