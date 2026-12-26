import { BRAND, type GameView, type Money, type PlayerId } from '@rota/shared';
import { browserStore } from '../../services/storage';
import { ACHIEVEMENTS, type Achievement } from './achievements';

const KEY = `${BRAND.storagePrefix}:partidas`;
/** Quantas partidas ficam na lista. As contas somam todas. */
const KEPT = 30;

/** Uma partida que esta pessoa viu até o fim. Sem apelido de ninguém: o que é dos outros some com a sala. */
export interface PlayedMatch {
  gameId: string;
  /** O lugar anotado. Duas abas podem ser duas pessoas da mesma mesa, e só a primeira a ver o fim conta. */
  playerId: PlayerId;
  endedAt: number;
  place: number;
  players: number;
  worth: Money;
  /** As conquistas que ela trouxe. */
  gained: string[];
}

export interface PlayRecord {
  games: number;
  wins: number;
  bestWorth: Money;
  achievements: string[];
  /** A mais recente primeiro. */
  recent: PlayedMatch[];
}

const EMPTY: PlayRecord = { games: 0, wins: 0, bestWorth: 0, achievements: [], recent: [] };

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const textsOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);

function readMatch(value: unknown): PlayedMatch[] {
  if (typeof value !== 'object' || value === null) return [];
  const { gameId, playerId, endedAt, place, players, worth, gained } = value as Record<string, unknown>;
  if (typeof gameId !== 'string' || typeof playerId !== 'string' || !isCount(endedAt) || !isCount(place) || !isCount(players) || !isCount(worth)) return [];
  return [{ gameId, playerId, endedAt, place, players, worth, gained: textsOf(gained) }];
}

/** O que está guardado neste aparelho. O que não der para ler vale como se não existisse: nada disso para o jogo. */
export function readRecord(): PlayRecord {
  try {
    const saved = JSON.parse(browserStore.get(KEY) ?? '{}') as Record<string, unknown>;
    const count = (value: unknown): number => (isCount(value) ? value : 0);
    return {
      games: count(saved.games),
      wins: count(saved.wins),
      bestWorth: count(saved.bestWorth),
      achievements: [...new Set(textsOf(saved.achievements))],
      recent: Array.isArray(saved.recent) ? saved.recent.flatMap(readMatch).slice(0, KEPT) : [],
    };
  } catch {
    return EMPTY;
  }
}

export const clearRecord = (): void => browserStore.remove(KEY);

/**
 * Anota a partida que acabou e devolve as conquistas que ela trouxe. Pode ser chamada quantas vezes for: a tela de fim
 * abre de novo a cada recarga, e a mesma partida conta uma vez só.
 */
export function noteMatch(game: GameView, myId: PlayerId): Achievement[] {
  const me = game.players[myId];
  const standing = game.result?.standings.find(({ playerId }) => playerId === myId);
  if (!me || !standing) return [];
  const record = readRecord();
  const known = record.recent.find(({ gameId }) => gameId === game.id);
  if (known) return known.playerId === myId ? ACHIEVEMENTS.filter(({ id }) => known.gained.includes(id)) : [];

  const totals = { games: record.games + 1, wins: record.wins + (standing.place === 1 ? 1 : 0) };
  const gained = ACHIEVEMENTS.filter(({ id, isDone }) => !record.achievements.includes(id) && isDone({ game, me, standing, totals }));
  const match: PlayedMatch = {
    gameId: game.id,
    playerId: myId,
    endedAt: game.endedAt ?? game.startedAt,
    place: standing.place,
    players: game.order.length,
    worth: Math.max(0, standing.netWorth),
    gained: gained.map(({ id }) => id),
  };
  const next: PlayRecord = {
    ...totals,
    bestWorth: Math.max(record.bestWorth, match.worth),
    achievements: [...record.achievements, ...match.gained],
    recent: [match, ...record.recent].slice(0, KEPT),
  };
  browserStore.set(KEY, JSON.stringify(next));
  return gained;
}
