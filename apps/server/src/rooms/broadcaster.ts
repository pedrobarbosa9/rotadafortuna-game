import type { GameEvent, PlayerId, RemovalReason, ServerToClientEvents } from '@rota/shared';
import type { Room } from './room';

export type PresenceKind = Parameters<ServerToClientEvents['player:presence']>[0]['kind'];

/** O que os serviços precisam avisar. Eles não sabem que existe um socket do outro lado. */
export interface Broadcaster {
  roomChanged(room: Room): void;
  gameChanged(room: Room, events: GameEvent[]): void;
  presence(room: Room, playerId: PlayerId, kind: PresenceKind): void;
  /** Manda embora quem só assistia, dizendo por quê. */
  dismissSpectators(room: Room, reason: RemovalReason): void;
}
