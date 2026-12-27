import {
  REACTION_NAMES,
  type GameEvent,
  type Highlights,
  type IdleAt,
  type Money,
  type PlayerId,
  type PropertyId,
  type PublicGameState,
  type ReactionId,
  type RemovalReason,
  type RoomView,
} from '@rota/shared';
import { useSyncExternalStore } from 'react';

export type Connection = 'connecting' | 'online' | 'offline' | 'replaced';

export interface LocalSession {
  code: string;
  playerId: PlayerId;
  name: string;
  token: string;
}

/** Sala a que esta tela só assiste. A senha serve para voltar depois de uma queda, e não é gravada. */
export interface Watching {
  code: string;
  password?: string;
}

/** Partida que só existe neste navegador. Enquanto ela está na tela, o que acontece na sala não a substitui. */
export type LocalTable = { kind: 'replay' } | { kind: 'lesson'; playerId: PlayerId };

/**
 * O patrimônio de cada pessoa em cada posição da repetição. A lista de quem sai da partida acaba ali, em null: zero é o
 * patrimônio de quem ainda joga sem nada.
 */
export type WorthLines = Readonly<Record<PlayerId, readonly (Money | null)[]>>;

/** Onde está a repetição de uma partida. As posições contam só as jogadas que têm algo a mostrar. */
export interface ReplayStatus {
  position: number;
  last: number;
  /** Posições em que cada turno começa. */
  turnStarts: readonly number[];
  worth: WorthLines;
  isPlaying: boolean;
  speed: number;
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
  /** Quem está na cela. Muda junto com o peão, e não só no fim da jogada: a carta que vem depois fica segundos na tela. */
  jailed: Record<PlayerId, boolean>;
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
  jailed: {},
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
  /** Por que o servidor não aceitou a conexão, se ele explicou. */
  refusal: string | null;
  session: LocalSession | null;
  watching: Watching | null;
  local: (LocalTable & { openedAt: number }) | null;
  replay: ReplayStatus | null;
  room: RoomView | null;
  /** Relógio do servidor menos o relógio local, em ms. */
  clockOffset: number;
  game: PublicGameState | null;
  history: GameEvent[];
  highlights: Highlights;
  /** Quando a mesa poderá seguir sem quem precisa agir, segundo o servidor. */
  idleAt: IdleAt;
  /** Sala em que esta pessoa acabou de perder o lugar, e por quê. */
  removal: { code: string; reason: RemovalReason } | null;
  scene: Scene;
  /** O que cada pessoa acabou de dizer à mesa. Some sozinho. */
  reactions: Record<PlayerId, { id: number; reaction: ReactionId } | undefined>;
  toasts: Toast[];
  /** Últimos acontecimentos, para leitores de tela. */
  announcements: { id: number; text: string }[];
  /** Pedidos ao servidor ainda sem resposta. */
  requestsInFlight: number;
}

let state: ClientState = {
  connection: 'connecting',
  refusal: null,
  session: null,
  watching: null,
  local: null,
  replay: null,
  room: null,
  clockOffset: 0,
  game: null,
  history: [],
  highlights: null,
  idleAt: null,
  removal: null,
  scene: EMPTY_SCENE,
  reactions: {},
  toasts: [],
  announcements: [],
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

export function subscribe(listener: () => void): () => void {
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

// --- Reações -------------------------------------------------------------------

/** Uma figura se vê de relance. Uma frase pode ser a resposta a uma proposta, e quem espera por ela olha para outro lado. */
const REACTION_MS = { figure: 3_000, phrase: 5_000 };
let nextReactionId = 1;

export function showReaction(playerId: PlayerId, reaction: ReactionId): void {
  const id = nextReactionId++;
  setState({ reactions: { ...state.reactions, [playerId]: { id, reaction } } });
  setTimeout(() => {
    if (state.reactions[playerId]?.id === id) setState({ reactions: { ...state.reactions, [playerId]: undefined } });
  }, REACTION_NAMES[reaction] ? REACTION_MS.figure : REACTION_MS.phrase);
}

// --- Leitores de tela ----------------------------------------------------------

/** Alguns ficam na página: trocar o texto rápido demais faria o leitor pular um deles. */
const ANNOUNCEMENTS_KEPT = 4;
let nextAnnouncementId = 1;

export function announce(text: string): void {
  setState({ announcements: [...state.announcements, { id: nextAnnouncementId++, text }].slice(-ANNOUNCEMENTS_KEPT) });
}
