import { RULESETS, pauseAllTimers } from '@rota/game-engine';
import {
  DEFAULT_SETTINGS,
  MIN_PLAYERS,
  PAWNS,
  PLAYER_COLORS,
  type PlayerId,
  type RoomSettings,
} from '@rota/shared';
import type { z } from 'zod';
import type { updatePlayerSchema } from '@rota/shared';
import type { RoomRepository } from '../database/roomRepository';
import type { GameService } from '../game/gameService';
import { AppError } from '../services/errors';
import { hashToken, newId, newRoomCode, newToken } from '../services/identity';
import { logError } from '../services/log';
import { isOffensiveName, looksLike } from '../services/nicknames';
import type { Broadcaster } from './broadcaster';
import { Room, type Member } from './room';
import type { RoomStore } from './roomStore';

type PlayerChanges = z.output<typeof updatePlayerSchema>;

export interface RoomServiceOptions {
  abandonGraceMs: number;
  hostGraceMs: number;
}

/** Ciclo de vida da sala: quem entra, quem sai, quem manda e quando a partida começa. */
export class RoomService {
  constructor(
    private readonly store: RoomStore,
    private readonly repository: RoomRepository,
    private readonly games: GameService,
    private readonly broadcaster: Broadcaster,
    private readonly options: RoomServiceOptions,
  ) {}

  /** Devolve só o código: a partir daqui, a sala é acessada como qualquer outra, pela fila dela. */
  async create(name: string, socketId: string): Promise<{ code: string; token: string }> {
    this.assertNameIsPolite(name);
    const token = newToken();
    const member = this.newMember(name, socketId, token, []);
    const room = new Room(newId(), await this.freeCode(), member.id, { ...DEFAULT_SETTINGS });
    room.members.push(member);
    await this.repository.saveRoom(room);
    this.store.add(room);
    return { code: room.code, token };
  }

  async join(room: Room, name: string, socketId: string): Promise<{ member: Member; token: string }> {
    if (room.status === 'FINISHED') {
      throw new AppError('ROOM_STARTED', 'Essa partida já terminou. Peça ao anfitrião para abrir uma nova.');
    }
    if (room.status === 'PLAYING') {
      throw new AppError('ROOM_STARTED', 'Essa partida já começou e não aceita novos jogadores.');
    }
    if (room.present.length >= room.settings.maxPlayers) {
      throw new AppError('ROOM_FULL', 'Essa sala está cheia.');
    }
    this.assertNameIsUsable(room, name);
    const token = newToken();
    const member = this.newMember(name, socketId, token, room.members);
    await this.changeRoom(room, () => {
      room.members = [...room.members, member];
    });
    return { member, token };
  }

  /** Reencontra o jogador pelo token. Devolve o socket anterior, se ainda estava aberto. */
  async resume(
    room: Room,
    token: string,
    socketId: string,
  ): Promise<{ member: Member; replacedSocketId: string | null }> {
    const tokenHash = hashToken(token);
    const member = room.present.find((item) => item.tokenHash === tokenHash);
    if (!member) {
      throw new AppError('INVALID_TOKEN', 'Sua participação nessa sala não vale mais.');
    }
    const previous = member.socketId;
    member.socketId = socketId;
    member.disconnectedAt = null;
    room.lastActivityAt = Date.now();
    await this.bestEffort('anfitrião', room, () => this.ensureHost(room));
    this.broadcaster.roomChanged(room);
    // Os outros tinham um prazo de espera que não vale mais.
    if (this.games.restartWaiting(room, member.id)) this.broadcaster.gameChanged(room, []);
    if (previous === null && room.status === 'PLAYING') {
      this.broadcaster.presence(room, member.id, 'RECONNECTED');
    }
    await this.bestEffort('relógio', room, () => this.games.syncTimers(room));
    return { member, replacedSocketId: previous === socketId ? null : previous };
  }

  async disconnect(room: Room, playerId: PlayerId, socketId: string): Promise<void> {
    const member = room.findMember(playerId);
    // Um socket antigo fechando depois de ter sido substituído não derruba o novo.
    if (!member || member.socketId !== socketId) return;
    member.socketId = null;
    member.disconnectedAt = Date.now();
    room.lastActivityAt = Date.now();
    this.broadcaster.roomChanged(room);
    if (room.status === 'PLAYING') this.broadcaster.presence(room, playerId, 'DISCONNECTED');
    if (room.hostId === playerId) this.scheduleHostCheck(room);
    await this.bestEffort('relógio', room, () => this.games.syncTimers(room));
  }

  /**
   * O computador do servidor dormiu, ou teve a hora acertada, de `from` a `to`. Ninguém podia jogar nem voltar
   * nesse intervalo: ele não conta para prazo nenhum, como quando o servidor é religado.
   */
  async skipGap(room: Room, from: number, to: number): Promise<void> {
    const shift = (instant: number): number => Math.min(to, instant + to - from);
    for (const member of room.members) {
      if (member.disconnectedAt !== null) member.disconnectedAt = shift(member.disconnectedAt);
    }
    if (room.findMember(room.hostId)?.socketId === null) this.scheduleHostCheck(room);
    this.broadcaster.roomChanged(room);
    if (room.waiting) room.waiting.since = shift(room.waiting.since);
    if (room.status !== 'PLAYING' || !room.game) return;
    // Só na memória, como ao carregar do banco: se a gravação a seguir falhar, os prazos ficam parados, e não vencidos.
    room.game = pauseAllTimers(room.game, from);
    this.broadcaster.gameChanged(room, []);
    await this.bestEffort('relógio', room, () => this.games.syncTimers(room));
  }

  async leave(room: Room, playerId: PlayerId): Promise<void> {
    const member = room.findMember(playerId);
    if (!member) return;
    await this.games.abandon(room, playerId);

    const undo = room.checkpoint();
    if (room.status === 'LOBBY') room.members = room.members.filter((item) => item.id !== playerId);
    member.hasLeft = true;
    member.socketId = null;
    const isEmpty = room.present.length === 0;
    if (!isEmpty && room.hostId === playerId) room.hostId = this.nextHost(room).id;
    try {
      if (isEmpty && room.status === 'LOBBY') await this.repository.deleteRoom(room.id);
      else await this.repository.saveRoom(room);
    } catch (error) {
      undo();
      throw error;
    }
    if (isEmpty) {
      // Depois de apagar do banco: quem esperava na fila não pode reencontrá-la lá.
      this.store.remove(room);
      return;
    }
    this.broadcaster.roomChanged(room);
    this.broadcaster.presence(room, playerId, 'LEFT');
    await this.bestEffort('relógio', room, () => this.games.syncTimers(room));
  }

  /**
   * Política de abandono. No lobby, o anfitrião libera a vaga de quem caiu. Na partida, qualquer participante
   * pode fazê-lo depois do prazo de espera, seja de quem caiu, seja de quem está conectado e não age. Nunca é
   * automático. Devolve o socket de quem ainda estava com a página aberta.
   */
  async removeAbsent(room: Room, requesterId: PlayerId, targetId: PlayerId): Promise<string | null> {
    const target = room.findMember(targetId);
    if (!target) throw new AppError('NOT_ALLOWED', 'Esse jogador já saiu.');
    const { socketId } = target;
    if (socketId !== null || target.disconnectedAt === null) {
      const idleAt = room.waiting?.playerId === targetId ? this.games.idleAt(room) : null;
      if (idleAt === null || Date.now() < idleAt) {
        throw new AppError('NOT_ALLOWED', 'Esse jogador está conectado e ainda tem tempo para agir.');
      }
    } else if (room.status === 'LOBBY') {
      this.assertHost(room, requesterId);
    } else if (Date.now() < target.disconnectedAt + this.options.abandonGraceMs) {
      throw new AppError('NOT_ALLOWED', 'Espere o prazo de reconexão terminar antes de remover esse jogador.');
    }
    await this.leave(room, targetId);
    return socketId;
  }

  /** O anfitrião tira alguém do lobby. Nada impede a pessoa de entrar de novo com o código: não há contas. */
  async kick(room: Room, requesterId: PlayerId, targetId: PlayerId): Promise<string | null> {
    this.assertLobby(room);
    this.assertHost(room, requesterId);
    if (targetId === requesterId) throw new AppError('NOT_ALLOWED', 'Para sair, use "Sair da sala".');
    const { socketId } = this.requireMember(room, targetId, 'Esse jogador já saiu.');
    await this.leave(room, targetId);
    return socketId;
  }

  async updatePlayer(room: Room, playerId: PlayerId, changes: PlayerChanges): Promise<void> {
    this.assertLobby(room);
    const member = this.requireMember(room, playerId);
    const others = room.present.filter((item) => item.id !== playerId);
    if (changes.name !== undefined) this.assertNameIsUsable(room, changes.name, playerId);
    if (changes.color && others.some((item) => item.color === changes.color)) {
      throw new AppError('CHOICE_TAKEN', 'Essa cor já foi escolhida por outro jogador.');
    }
    if (changes.pawn && others.some((item) => item.pawn === changes.pawn)) {
      throw new AppError('CHOICE_TAKEN', 'Esse peão já foi escolhido por outro jogador.');
    }
    await this.changeRoom(room, () => Object.assign(member, changes));
  }

  async updateSettings(room: Room, playerId: PlayerId, settings: RoomSettings): Promise<void> {
    this.assertLobby(room);
    this.assertHost(room, playerId);
    if (!(settings.rulesetId in RULESETS)) throw new AppError('INVALID_PAYLOAD', 'Conjunto de regras desconhecido.');
    if (settings.maxPlayers < room.present.length) {
      throw new AppError('NOT_ALLOWED', 'Já há mais jogadores na sala do que esse limite.');
    }
    await this.changeRoom(room, () => {
      room.settings = settings;
      // Mudou a regra, todos confirmam de novo: ninguém joga uma variante sem saber.
      for (const member of room.members) member.ready = false;
    });
  }

  async start(room: Room, playerId: PlayerId): Promise<void> {
    this.assertLobby(room);
    this.assertHost(room, playerId);
    if (room.present.length < MIN_PLAYERS) {
      throw new AppError('NOT_ENOUGH_PLAYERS', `A partida precisa de pelo menos ${MIN_PLAYERS} jogadores.`);
    }
    const absent = room.present.find((member) => member.socketId === null);
    if (absent) {
      throw new AppError('NOT_ALLOWED', `${absent.name} está sem conexão. Espere voltar ou libere a vaga.`);
    }
    await this.games.start(room);
    this.broadcaster.roomChanged(room);
  }

  /** Volta ao lobby com quem ficou, mantendo código, cores e regras. */
  async rematch(room: Room, playerId: PlayerId): Promise<void> {
    this.assertHost(room, playerId);
    if (room.status !== 'FINISHED') {
      throw new AppError('NOT_ALLOWED', 'A partida atual ainda não terminou.');
    }
    await this.changeRoom(room, () => {
      room.members = room.connected;
      for (const member of room.members) member.ready = false;
      room.status = 'LOBBY';
      room.game = null;
      room.recentEvents = [];
      room.highlights = null;
      room.processedCommands = new Set();
    });
  }

  // --- Apoio -----------------------------------------------------------------

  /** Muda, grava e só então avisa. Se a gravação falhar, a memória volta ao que o banco tem. */
  private async changeRoom(room: Room, change: () => void): Promise<void> {
    const undo = room.checkpoint();
    change();
    try {
      await this.repository.saveRoom(room);
    } catch (error) {
      undo();
      throw error;
    }
    room.lastActivityAt = Date.now();
    this.broadcaster.roomChanged(room);
  }

  /**
   * Para o que acompanha uma mudança de presença. Estar conectado é um fato: não pode ser desfeito
   * porque o relógio ou o cargo não foram gravados. A próxima jogada acerta os dois.
   */
  private async bestEffort(what: string, room: Room, task: () => Promise<unknown>): Promise<void> {
    try {
      await task();
    } catch (error) {
      logError(what, error, { room: room.code });
    }
  }

  private newMember(name: string, socketId: string, token: string, existing: Member[]): Member {
    const taken = existing.filter((member) => !member.hasLeft);
    return {
      id: newId(),
      name,
      color: PLAYER_COLORS.find((color) => !taken.some((member) => member.color === color))!,
      pawn: PAWNS.find((pawn) => !taken.some((member) => member.pawn === pawn))!,
      seat: Math.max(-1, ...existing.map((member) => member.seat)) + 1,
      ready: false,
      tokenHash: hashToken(token),
      hasLeft: false,
      socketId,
      disconnectedAt: null,
      waitedMs: 0,
    };
  }

  private async freeCode(): Promise<string> {
    for (;;) {
      const code = newRoomCode();
      if (!(await this.repository.isCodeTaken(code))) return code;
    }
  }

  private nextHost(room: Room): Member {
    return (room.connected[0] ?? room.present[0])!;
  }

  private scheduleHostCheck(room: Room): void {
    if (room.hostTimer) clearTimeout(room.hostTimer);
    room.hostTimer = setTimeout(() => {
      room.queue
        .run(async () => {
          if (await this.ensureHost(room)) this.broadcaster.roomChanged(room);
        })
        .catch((error: unknown) => logError('anfitrião', error, { room: room.code }));
    }, this.options.hostGraceMs + 10);
  }

  /** Um F5 não custa o cargo: só transfere depois do prazo, e se houver alguém conectado. */
  private async ensureHost(room: Room): Promise<boolean> {
    const host = room.findMember(room.hostId);
    const absentFor = host?.disconnectedAt != null ? Date.now() - host.disconnectedAt : 0;
    const hostIsFine = host && (host.socketId !== null || absentFor < this.options.hostGraceMs);
    const heir = room.connected[0];
    if (hostIsFine || !heir) return false;
    const undo = room.checkpoint();
    room.hostId = heir.id;
    try {
      await this.repository.saveRoom(room);
    } catch (error) {
      undo();
      throw error;
    }
    return true;
  }

  private requireMember(room: Room, playerId: PlayerId, otherwise?: string): Member {
    const member = room.findMember(playerId);
    if (member) return member;
    throw otherwise ? new AppError('NOT_ALLOWED', otherwise) : new AppError('NOT_IN_ROOM', 'Você não está nesta sala.');
  }

  private assertHost(room: Room, playerId: PlayerId): void {
    if (room.hostId !== playerId) throw new AppError('NOT_HOST', 'Só o anfitrião pode fazer isso.');
  }

  private assertLobby(room: Room): void {
    if (room.status !== 'LOBBY') throw new AppError('ROOM_STARTED', 'A partida já começou.');
  }

  private assertNameIsPolite(name: string): void {
    if (isOffensiveName(name)) {
      throw new AppError('NAME_NOT_ALLOWED', 'Esse apelido pode ofender alguém da mesa. Escolha outro, por favor.');
    }
  }

  /** Livre na sala e aceitável para quem vai dividir a mesa. */
  private assertNameIsUsable(room: Room, name: string, exceptId?: PlayerId): void {
    this.assertNameIsPolite(name);
    if (room.present.some((member) => member.id !== exceptId && looksLike(member.name, name))) {
      throw new AppError('NAME_TAKEN', 'Já há alguém com esse apelido na sala. Escolha outro.');
    }
  }
}
