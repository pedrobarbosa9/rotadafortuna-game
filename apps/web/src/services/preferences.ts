import { BRAND } from '@rota/shared';
import { useSyncExternalStore } from 'react';
import { browserStore } from './storage';

/** O piso do centro da mesa. */
export const FLOORS = ['copacabana', 'ipanema', 'sao-paulo', 'curitiba', 'liso'] as const;
export type Floor = (typeof FLOORS)[number];

/** Escolhas deste aparelho. O servidor não sabe delas. */
export interface Preferences {
  /** Começa desligado: é comum todo mundo jogar na mesma sala, e seis aparelhos tocariam juntos. */
  sound: boolean;
  /** Música de fundo, também desligada no começo. Independe do som. */
  music: boolean;
  /** Motivos dos grupos bem mais fortes, para quem não separa as cores. */
  boldPatterns: boolean;
  /** Dados e peões na metade do tempo, só nesta tela. Os outros veem no ritmo deles. */
  fastMotion: boolean;
  /** A pessoa pediu avisos fora da tela: cada sala nova a inscreve de novo. */
  notices: boolean;
  /** Celular: a tela não se apaga durante a partida. */
  keepAwake: boolean;
  /** Celular: vibra quando a mesa passa a esperar por esta pessoa. */
  vibration: boolean;
  floor: Floor;
}

const KEY = `${BRAND.storagePrefix}:preferencias`;
const DEFAULTS: Preferences = { sound: false, music: false, boldPatterns: false, fastMotion: false, notices: false, keepAwake: true, vibration: true, floor: 'copacabana' };

function read(): Preferences {
  try {
    const saved = JSON.parse(browserStore.get(KEY) ?? '{}') as Record<string, unknown>;
    const known = Object.entries(DEFAULTS).map(([key, value]) => [key, typeof saved[key] === typeof value ? saved[key] : value]);
    const preferences = Object.fromEntries(known) as Preferences;
    return FLOORS.includes(preferences.floor) ? preferences : { ...preferences, floor: DEFAULTS.floor };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

export const getPreferences = (): Preferences => current;

export function setPreferences(change: Partial<Preferences>): void {
  current = { ...current, ...change };
  browserStore.set(KEY, JSON.stringify(current));
  applyPatterns();
  listeners.forEach((listener) => listener());
}

/** O CSS cuida do resto. Chamado também ao abrir a página, antes do primeiro desenho. */
export function applyPatterns(): void {
  document.documentElement.toggleAttribute('data-padroes-fortes', current.boldPatterns);
}

export function watchPreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePreferences = (): Preferences => useSyncExternalStore(watchPreferences, () => current);
