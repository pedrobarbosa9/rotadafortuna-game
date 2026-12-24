import { BRAND, ROOM_RETENTION_DAYS } from '@rota/shared';
import { browserStore, tabStore, type SafeStore } from './storage';
import type { LocalSession } from './store';

const ROOM_PREFIX = `${BRAND.storagePrefix}:sala:`;
const roomKey = (code: string): string => ROOM_PREFIX + code;
const NAME_KEY = `${BRAND.storagePrefix}:apelido`;
const RETENTION_MS = ROOM_RETENTION_DAYS * 86_400_000;

/** Um lugar guardado, com a última vez em que foi usado. As versões anteriores do jogo não anotavam a hora. */
export type SavedSession = LocalSession & { savedAt?: number };

function read(store: SafeStore, key: string): SavedSession | null {
  try {
    const raw = store.get(key);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

/**
 * A sessão fica em dois lugares. O da aba sobrevive ao F5 e permite jogar com pessoas
 * diferentes em abas diferentes; o do navegador permite voltar depois de fechar tudo.
 */
export function saveSession(session: LocalSession): void {
  const raw = JSON.stringify({ ...session, savedAt: Date.now() } satisfies SavedSession);
  tabStore.set(roomKey(session.code), raw);
  browserStore.set(roomKey(session.code), raw);
  browserStore.set(NAME_KEY, session.name);
}

export const tabSession = (code: string): LocalSession | null => read(tabStore, roomKey(code));
export const savedSession = (code: string): LocalSession | null => read(browserStore, roomKey(code));

export function forgetSession(code: string): void {
  const own = tabSession(code);
  tabStore.remove(roomKey(code));
  if (!own || savedSession(code)?.token === own.token) browserStore.remove(roomKey(code));
}

/**
 * Os lugares guardados neste navegador, do mais recente ao mais antigo. Aproveita para apagar os de salas que o
 * servidor também já apagou: sem isto, cada sala deixaria aqui um apelido e um token para sempre.
 */
export function savedSessions(now = Date.now()): SavedSession[] {
  const sessions: SavedSession[] = [];
  for (const key of browserStore.keys()) {
    if (!key.startsWith(ROOM_PREFIX)) continue;
    const session = read(browserStore, key);
    if (!session?.token || now - (session.savedAt ?? now) > RETENTION_MS) browserStore.remove(key);
    else {
      // Guardado antes de a hora existir: o prazo começa a contar hoje.
      if (session.savedAt === undefined) browserStore.set(key, JSON.stringify({ ...session, savedAt: now }));
      sessions.push({ ...session, savedAt: session.savedAt ?? now });
    }
  }
  return sessions.sort((a, b) => b.savedAt! - a.savedAt!);
}

export const lastName = (): string => browserStore.get(NAME_KEY) ?? '';
