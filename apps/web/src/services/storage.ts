export interface SafeStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(): string[];
  /** Se algo só existe na memória desta página, e recarregar o perderia. */
  hasUnsaved(): boolean;
}

/**
 * O armazenamento do navegador pode faltar: com os cookies bloqueados, só de ler `window.localStorage` o navegador
 * lança um erro, e com ele cheio, gravar também. Nenhum dos dois pode impedir alguém de jogar: o que não puder ser
 * guardado vale até a página fechar.
 */
function safeStore(name: 'localStorage' | 'sessionStorage'): SafeStore {
  const unsaved = new Map<string, string>();
  const attempt = <T>(run: (storage: Storage) => T, otherwise: T): T => {
    try {
      return run(window[name]);
    } catch {
      return otherwise;
    }
  };
  return {
    get: (key) => unsaved.get(key) ?? attempt((storage) => storage.getItem(key), null),
    set(key, value) {
      unsaved.set(key, value);
      attempt((storage) => {
        storage.setItem(key, value);
        unsaved.delete(key);
      }, undefined);
    },
    remove(key) {
      unsaved.delete(key);
      attempt((storage) => storage.removeItem(key), undefined);
    },
    hasUnsaved: () => unsaved.size > 0,
    keys: () => [...new Set([...unsaved.keys(), ...attempt((storage) => Object.keys(storage), [])])],
  };
}

/** Sobrevive a fechar tudo. */
export const browserStore = safeStore('localStorage');
/** Sobrevive ao F5, e cada aba tem o seu. */
export const tabStore = safeStore('sessionStorage');
