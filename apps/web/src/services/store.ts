import type {
  GameEvent,
  PlayerId,
  PropertyId,
  PublicGameState,
  RoomView,
} from '@rota/shared';
import { useSyncExternalStore } from 'react';

export type Connection = 'connecting' | 'online' | 'offline' | 'replaced';

export interface LocalSession {
  code: string;
  playerId: PlayerId;
  name: string;
  token: string;
}

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'error';
  text: string;
}

export type EliminationEvent = Extract<GameEvent, { type: 'PLAYER_ELIMINATED' }>;

/**
 * O que a mesa está mostrando agora. Difere do estado oficial só durante as animações:
 * a cena alcança o estado e os dois voltam a coincidir.
 */
export interface Scene {
  /** Há animação em curso; os botões de ação esperam. */
  busy: boolean;
  positions: Record<PlayerId, number>;
  cash: Record<PlayerId, number>;
  dice: { values: [number, number]; rolling: boolean; rollId: number } | null;
  card: { cardId: string; playerId: PlayerId } | null;
  /** Última variação de saldo de cada jogador, para o valor que sobe no painel. */
  floats: Record<PlayerId, { id: number; amount: number } | undefined>;
  highlight: PropertyId | null;
  /** Deslocamento direto (detenção): o peão atravessa a mesa em vez de andar casa a casa. */
  gliding: boolean;
  elimination: EliminationEvent | null;
}

export const EMPTY_SCENE: Scene = {
  busy: false,
  positions: {},
  cash: {},
  dice: null,
  card: null,
  floats: {},
  highlight: null,
  gliding: false,
  elimination: null,
};

export interface ClientState {
  connection: Connection;
  session: LocalSession | null;
  room: RoomView | null;
  /** Relógio do servidor menos o relógio local, em ms. */
  clockOffset: number;
  game: PublicGameState | null;
  history: GameEvent[];
  scene: Scene;
  toasts: Toast[];
  /** Pedidos ao servidor ainda sem resposta. */
  requestsInFlight: number;
}

let state: ClientState = {
  connection: 'connecting',
  session: null,
  room: null,
  clockOffset: 0,
  game: null,
  history: [],
  scene: EMPTY_SCENE,
  toasts: [],
  requestsInFlight: 0,
};
const listeners = new Set<() => void>();

export const getState = (): ClientState => state;

export function setState(change: Partial<ClientState>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

export function setScene(change: Partial<Scene>): void {
  setState({ scene: { ...state.scene, ...change } });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** O seletor deve devolver um valor já guardado no estado, não um objeto novo. */
export function useClient<T>(selector: (state: ClientState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

// --- Avisos ------------------------------------------------------------------

let nextToastId = 1;
const TOAST_MS = 5_000;

export function toast(text: string, tone: Toast['tone'] = 'info'): void {
  const id = nextToastId++;
  setState({ toasts: [...state.toasts.filter((item) => item.text !== text), { id, tone, text }].slice(-3) });
  setTimeout(() => dismissToast(id), TOAST_MS);
}

export function dismissToast(id: number): void {
  setState({ toasts: state.toasts.filter((item) => item.id !== id) });
}
