import { BRAND } from '@rota/shared';
import { useSyncExternalStore } from 'react';
import { browserStore } from './storage';

/** O piso do centro da mesa. */
export const FLOORS = ['copacabana', 'ipanema', 'sao-paulo', 'curitiba', 'liso'] as const;
export type Floor = (typeof FLOORS)[number];

/** Escolhas deste aparelho. O servidor não sabe delas. */
export interface Preferences {
  sound: boolean;
  /** Música de fundo. Independe do som. */
  music: boolean;
  /** Os dois em silêncio de uma vez, sem esquecer qual deles a pessoa quer. */
  muted: boolean;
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
/** Quem pede ao navegador para economizar dados não recebe um megabyte de música a cada dois minutos. */
const savesData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
const DEFAULTS: Preferences = { sound: true, music: !savesData, muted: false, boldPatterns: false, fastMotion: false, notices: false, keepAwake: true, vibration: true, floor: 'copacabana' };

function read(): Preferences {
  try {
    const saved = JSON.parse(browserStore.get(KEY) ?? '{}') as Record<string, unknown>;
    // Antes o som vinha desligado, e guardar qualquer outra escolha gravava isso junto: não era um pedido de silêncio.
    if (!('muted' in saved)) delete saved.sound;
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

/** Liga ou desliga um dos dois. Com tudo em silêncio, ligar um não traz o outro de volta sem ninguém pedir. */
export function setAudible(kind: 'sound' | 'music', isOn: boolean): void {
  const other = kind === 'sound' ? 'music' : 'sound';
  setPreferences({ [kind]: isOn, muted: false, ...(current.muted && { [other]: false }) });
}

/** O botão de silenciar. Quem tinha desligado os dois e toca nele quer ouvir alguma coisa. */
export function toggleMuted(): void {
  const { sound, music, muted } = current;
  if (!sound && !music) setPreferences({ sound: true, music: true, muted: false });
  else setPreferences({ muted: !muted });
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
