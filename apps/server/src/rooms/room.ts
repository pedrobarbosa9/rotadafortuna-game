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
  PushTarget,
  Streak,
} from '@rota/shared';
import { OfferMemory } from '@rota/game-engine';
import type { LogContext } from '../services/log';
import { SerialQueue } from '../services/serialQueue';

export interface Member {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  pawn: Pawn;
  seat: number;
  ready: boolean;
  tokenHash: string;
  /** Lugar ocupado por um bot. Nunca tem conexão, e o token dele ninguém conhece. */
  isBot: boolean;
  /** O bot joga por esta pessoa enquanto ela não volta. */
  playedByBot: boolean;
  /** Saiu por vontade própria ou foi removido. O token deixa de valer. */
  hasLeft: boolean;
  /** Conexão atual. A identidade é o id + token; o socket é descartável. */
  socketId: string | null;
  disconnectedAt: number | null;
  /** Quanto a mesa já esperou por esta pessoa desde a última ação dela, somando turnos. Não vai para o banco. */
  waitedMs: number;
  /** Está com a mesa na frente, segundo a própria página. Só decide se um aviso fora da tela é preciso. */
  isLooking: boolean;
  /** Navegadores em que esta pessoa pediu avisos. Segredo: nunca sai em `toRoomView`. */
  pushTargets: PushTarget[];
}

/** Quantos eventos recentes vão junto com o estado em uma (re)conexão. */
export const RECENT_EVENTS = 80;

export class Room {
  readonly queue = new SerialQueue();
  status: RoomStatus = 'LOBBY';
  members: Member[] = [];
  /** Nulo quando basta o código. */
  passwordHash: string | null = null;
  game: GameState | null = null;
  recentEvents: GameEvent[] = [];
  /** Escolhidos uma vez, quando a partida termina. */
  highlights: Highlights = null;
  /** Chaves "jogador:solicitação" já executadas nesta partida. */
  processedCommands = new Set<string>();
  /** Conexões que só assistem. Não têm lugar nem fazem relógio nenhum correr. */
  readonly spectators = new Set<string>();
  /** Os relógios pararam neste instante sem uma transição que o registre. A próxima leva a anotação para o replay. */
  pausedAt: number | null = null;
  deadlineTimer: NodeJS.Timeout | null = null;
  hostTimer: NodeJS.Timeout | null = null;
  soonTimer: NodeJS.Timeout | null = null;
  botTimer: NodeJS.Timeout | null = null;
  /** Quando a tela termina de mostrar o que já aconteceu, em `steadyNow`. O bot espera por ela. */
  sceneEndsAt = 0;
  /** Quem está construindo, vendendo ou hipotecando em sequência. As repetições passam depressa. */
  streak: Streak | null = null;
  /** Recusas seguidas de uma jogada de bot. */
  botFailures = 0;
  /** O que os bots já propuseram nesta partida. */
  botOffers = new OfferMemory();
  /** Partidas vencidas por cada lugar nesta sala. O banco guarda quem venceu cada uma; aqui fica só a soma. */
  wins = new Map<PlayerId, number>();
  openedAt = Date.now();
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

  /** Gente com a página aberta. Bots não contam: sem ninguém aqui, a mesa para. */
  get connected(): Member[] {
    return this.present.filter((member) => member.socketId !== null);
  }

  /** Ninguém jogando nem assistindo: pode sair da memória. */
  get isEmpty(): boolean {
    return this.connected.length === 0 && this.spectators.size === 0;
  }

  get people(): Member[] {
    return this.present.filter((member) => !member.isBot);
  }

  findMember(playerId: PlayerId): Member | undefined {
    return this.present.find((member) => member.id === playerId);
  }

  isConnected(playerId: PlayerId): boolean {
    return this.connected.some((member) => member.id === playerId);
  }

  /** Se esta pessoa, ou um bot no lugar dela, pode agir agora. É o que faz o relógio dela correr. */
  canAct(playerId: PlayerId): boolean {
    return this.isConnected(playerId) || (this.isPlayedByBot(playerId) && this.connected.length > 0);
  }

  isPlayedByBot(playerId: PlayerId): boolean {
    const member = this.findMember(playerId);
    return member !== undefined && (member.isBot || member.playedByBot);
  }

  /** Como a sala aparece no log. Os apelidos vão só para serem apagados do texto. */
  get logContext(): LogContext {
    return { room: this.id, game: this.game?.id, names: this.members.filter(({ isBot }) => !isBot).map(({ name }) => name) };
  }

  /** Guarda o estado atual e devolve como voltar a ele, se a gravação de uma mudança falhar. */
  checkpoint(): () => void {
    const { status, hostId, settings, passwordHash, game, recentEvents, highlights, members } = this;
    const copies = members.map((member) => ({ ...member }));
    const commands = new Set(this.processedCommands);
    return () => {
      members.forEach((member, i) => Object.assign(member, copies[i]));
      Object.assign(this, {
        status, hostId, settings, passwordHash, game, recentEvents, highlights, members, processedCommands: commands,
      });
    };
  }

  stopTimers(): void {
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    if (this.hostTimer) clearTimeout(this.hostTimer);
    if (this.soonTimer) clearTimeout(this.soonTimer);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.deadlineTimer = null;
    this.hostTimer = null;
    this.soonTimer = null;
    this.botTimer = null;
  }
}

function removableAt(room: Room, member: Member, abandonGraceMs: number): number | null {
  if (member.isBot || member.socketId !== null || member.disconnectedAt === null || member.hasLeft) return null;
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
    hasPassword: room.passwordHash !== null,
    players: [...listed]
      .sort((a, b) => a.seat - b.seat)
      .map((member) => ({
        id: member.id,
        name: member.name,
        color: member.color,
        pawn: member.pawn,
        ready: member.ready,
        connected: !member.hasLeft && (member.isBot || member.socketId !== null),
        isBot: member.isBot,
        playedByBot: member.playedByBot,
        removableAt: removableAt(room, member, abandonGraceMs),
        wins: room.wins.get(member.id) ?? 0,
      })),
    spectators: room.spectators.size,
    openedAt: room.openedAt,
    serverNow: Date.now(),
  };
}

export function toRoomPreview(room: Room): RoomPreview {
  const { code, status } = room;
  if (room.passwordHash !== null) return { code, status, hasPassword: true, allowsSpectators: room.settings.allowsSpectators };
  return {
    code,
    status,
    hasPassword: false,
    hostName: room.members.find((member) => member.id === room.hostId)?.name ?? '',
    settings: room.settings,
    players: room.present.map(({ name, color, pawn, socketId, isBot }) => ({
      name,
      color,
      pawn,
      isBot,
      connected: isBot || socketId !== null,
    })),
  };
}
