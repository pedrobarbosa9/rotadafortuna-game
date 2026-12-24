import type {
  GameEvent,
  GameState,
  Highlights,
  Pawn,
  PlayerColor,
  PlayerId,
  RoomPreview,
  RoomSettings,
  RoomStatus,
  RoomView,
} from '@rota/shared';
import { SerialQueue } from '../services/serialQueue';

export interface Member {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  pawn: Pawn;
  seat: number;
  ready: boolean;
  tokenHash: string;
  /** Saiu por vontade própria ou foi removido. O token deixa de valer. */
  hasLeft: boolean;
  /** Conexão atual. A identidade é o id + token; o socket é descartável. */
  socketId: string | null;
  disconnectedAt: number | null;
  /** Quanto a mesa já esperou por esta pessoa desde a última ação dela, somando turnos. Não vai para o banco. */
  waitedMs: number;
}

/** Quantos eventos recentes vão junto com o estado em uma (re)conexão. */
export const RECENT_EVENTS = 80;

export class Room {
  readonly queue = new SerialQueue();
  status: RoomStatus = 'LOBBY';
  members: Member[] = [];
  game: GameState | null = null;
  recentEvents: GameEvent[] = [];
  /** Escolhidos uma vez, quando a partida termina. */
  highlights: Highlights = null;
  /** Chaves "jogador:solicitação" já executadas nesta partida. */
  processedCommands = new Set<string>();
  deadlineTimer: NodeJS.Timeout | null = null;
  hostTimer: NodeJS.Timeout | null = null;
  lastActivityAt = Date.now();
  /** Saiu da memória. Quem ainda tiver esta referência precisa buscar a sala de novo. */
  isDiscarded = false;
  /** Quem a mesa espera agora, e desde quando. */
  waiting: { playerId: PlayerId; since: number } | null = null;
  /** Uma gravação falhou sem dizer se valeu. O banco precisa ser consultado antes da próxima jogada. */
  needsReconciliation = false;
  /** Por que o relógio não pôde ser gravado da última vez, para não registrar a mesma falha a cada tentativa. */
  clockFailure: string | null = null;

  constructor(
    readonly id: string,
    readonly code: string,
    public hostId: PlayerId,
    public settings: RoomSettings,
  ) {}

  get present(): Member[] {
    return this.members.filter((member) => !member.hasLeft);
  }

  get connected(): Member[] {
    return this.present.filter((member) => member.socketId !== null);
  }

  findMember(playerId: PlayerId): Member | undefined {
    return this.present.find((member) => member.id === playerId);
  }

  isConnected(playerId: PlayerId): boolean {
    return this.connected.some((member) => member.id === playerId);
  }

  /** Guarda o estado atual e devolve como voltar a ele, se a gravação de uma mudança falhar. */
  checkpoint(): () => void {
    const { status, hostId, settings, game, recentEvents, highlights, members } = this;
    const copies = members.map((member) => ({ ...member }));
    const commands = new Set(this.processedCommands);
    return () => {
      members.forEach((member, i) => Object.assign(member, copies[i]));
      Object.assign(this, { status, hostId, settings, game, recentEvents, highlights, members, processedCommands: commands });
    };
  }

  stopTimers(): void {
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    if (this.hostTimer) clearTimeout(this.hostTimer);
    this.deadlineTimer = null;
    this.hostTimer = null;
  }
}

function removableAt(room: Room, member: Member, abandonGraceMs: number): number | null {
  if (member.socketId !== null || member.disconnectedAt === null || member.hasLeft) return null;
  if (room.status === 'LOBBY') return member.disconnectedAt;
  const stillPlaying = room.status === 'PLAYING' && room.game?.players[member.id]?.status === 'ACTIVE';
  return stillPlaying ? member.disconnectedAt + abandonGraceMs : null;
}

export function toRoomView(room: Room, abandonGraceMs: number): RoomView {
  // Durante e após a partida, quem saiu continua na lista: o histórico ainda fala dele.
  const listed = room.status === 'LOBBY' ? room.present : room.members;
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    settings: room.settings,
    players: [...listed]
      .sort((a, b) => a.seat - b.seat)
      .map((member) => ({
        id: member.id,
        name: member.name,
        color: member.color,
        pawn: member.pawn,
        ready: member.ready,
        connected: !member.hasLeft && member.socketId !== null,
        removableAt: removableAt(room, member, abandonGraceMs),
      })),
    serverNow: Date.now(),
  };
}

export function toRoomPreview(room: Room): RoomPreview {
  return {
    code: room.code,
    status: room.status,
    hostName: room.members.find((member) => member.id === room.hostId)?.name ?? '',
    settings: room.settings,
    players: room.present.map(({ name, color, pawn, socketId }) => ({
      name,
      color,
      pawn,
      connected: socketId !== null,
    })),
  };
}
