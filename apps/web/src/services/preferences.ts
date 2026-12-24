import { BRAND } from '@rota/shared';
import { useSyncExternalStore } from 'react';

/** Escolhas deste aparelho. O servidor não sabe delas. */
export interface Preferences {
  /** Começa desligado: é comum todo mundo jogar na mesma sala, e seis aparelhos tocariam juntos. */
  sound: boolean;
  /** Motivos dos grupos bem mais fortes, para quem não separa as cores. */
  boldPatterns: boolean;
  /** A pessoa pediu avisos fora da tela: cada sala nova a inscreve de novo. */
  notices: boolean;
}

const KEY = `${BRAND.storagePrefix}:preferencias`;
const DEFAULTS: Preferences = { sound: false, boldPatterns: false, notices: false };

function read(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const isOn = (key: keyof Preferences): boolean => (typeof saved[key] === 'boolean' ? saved[key] : DEFAULTS[key]);
    return { sound: isOn('sound'), boldPatterns: isOn('boldPatterns'), notices: isOn('notices') };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

export const getPreferences = (): Preferences => current;

export function setPreferences(change: Partial<Preferences>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Navegação restrita: a escolha vale até a página fechar.
  }
  applyPatterns();
  listeners.forEach((listener) => listener());
}

/** O CSS cuida do resto. Chamado também ao abrir a página, antes do primeiro desenho. */
export function applyPatterns(): void {
  document.documentElement.toggleAttribute('data-padroes-fortes', current.boldPatterns);
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
