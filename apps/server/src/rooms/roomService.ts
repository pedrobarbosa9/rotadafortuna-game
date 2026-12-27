import { isDeepStrictEqual } from 'node:util';
import { DEFAULT_SETTINGS, pauseAllTimers, styleOfBot } from '@rota/game-engine';
import {
  BOT_NAMES,
  MAX_SPECTATORS,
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
import { cryptoRng, hashToken, newId, newRoomCode, newToken } from '../services/identity';
import { logError } from '../services/log';
import { hashPassword } from '../services/password';
import { isOffensiveName, looksLike } from '../services/nicknames';
import type { Broadcaster } from './broadcaster';
import { PasswordGate } from './passwordGate';
import { Room, type Member } from './room';
import type { RoomStore } from './roomStore';

type PlayerChanges = z.output<typeof updatePlayerSchema>;

export interface RoomServiceOptions {
  abandonGraceMs: number;
  hostGraceMs: number;
  rateLimitFactor: number;
}

export interface NewRoom {
  name: string;
  password?: string | undefined;
  settings?: RoomSettings | undefined;
}

/** Quem quer entrar. O endereço serve só para limitar as tentativas de senha. */
export interface Newcomer {
  name: string;
  password?: string | undefined;
  address: string;
}

/** Ciclo de vida da sala: quem entra, quem sai, quem manda e quando a partida começa. */
export class RoomService {
  private readonly gate: PasswordGate;

  constructor(
    private readonly store: RoomStore,
    private readonly repository: RoomRepository,
    private readonly games: GameService,
    private readonly broadcaster: Broadcaster,
    private readonly options: RoomServiceOptions,
  ) {
    this.gate = new PasswordGate(options.rateLimitFactor);
  }

  /** Solta os limites de tentativa que já voltaram ao começo. */
  sweep(): void {
    this.gate.sweep();
  }

  /** Devolve só o código: a partir daqui, a sala é acessada como qualquer outra, pela fila dela. */
  async create({ name, password, settings = DEFAULT_SETTINGS }: NewRoom, socketId: string): Promise<{ code: string; token: string }> {
    this.assertNameIsPolite(name);
    const token = newToken();
    const member = this.newMember({ name, socketId }, token, []);
    const room = new Room(newId(), await this.freeCode(), member.id, settings);
    room.members.push(member);
    if (password !== undefined) room.passwordHash = await hashPassword(password);
    await this.repository.saveRoom(room);
    this.store.add(room);
    return { code: room.code, token };
  }

  async join(room: Room, { name, password, address }: Newcomer, socketId: string): Promise<{ member: Member; token: string }> {
    if (room.status === 'FINISHED') {
      throw new AppError('ROOM_STARTED', 'Essa partida já terminou. Peça ao anfitrião para abrir uma nova.');
    }
    if (room.status === 'PLAYING') {
      throw new AppError('ROOM_STARTED', 'Essa partida já começou e não aceita novos jogadores.');
    }
    // Antes do resto: sem a senha, ninguém descobre se há vaga nem que apelidos estão na mesa.
    await this.gate.check(room, password, address);
    if (room.present.length >= room.settings.maxPlayers) {
      throw new AppError('ROOM_FULL', 'Essa sala está cheia.');
    }
    this.assertNameIsUsable(room, name);
    const token = newToken();
    const member = this.newMember({ name, socketId }, token, room.members);
    await this.changeRoom(room, () => {
      room.members = [...room.members, member];
    });
    return { member, token };
  }

  /** Só assistir. Quem já assiste pode pedir de novo, para receber a mesa como está agora. */
  async spectate(room: Room, { password, address }: Omit<Newcomer, 'name'>, socketId: string): Promise<void> {
    if (room.spectators.has(socketId)) return;
    await this.gate.check(room, password, address);
    if (!room.settings.allowsSpectators) {
      throw new AppError('NOT_ALLOWED', 'Esta sala não aceita quem só quer assistir. O anfitrião pode liberar no lobby.');
    }
    if (room.spectators.size >= MAX_SPECTATORS) {
      throw new AppError('ROOM_FULL', `Já há ${MAX_SPECTATORS} pessoas assistindo a esta sala. Tente de novo mais tarde.`);
    }
    room.spectators.add(socketId);
    this.broadcaster.roomChanged(room);
  }

  stopSpectating(room: Room, socketId: string): void {
    if (room.spectators.delete(socketId)) this.broadcaster.roomChanged(room);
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
    const hadBot = member.playedByBot;
    member.socketId = socketId;
    member.disconnectedAt = null;
    member.playedByBot = false;
    // Vale até a página dizer o contrário.
    member.isLooking = true;
    room.lastActivityAt = Date.now();
    await this.checkHost(room);
    this.broadcaster.roomChanged(room);
    // Os outros tinham um prazo de espera que não vale mais.
    if (this.games.restartWaiting(room, member.id)) this.broadcaster.gameChanged(room, []);
    if (previous === null && room.status === 'PLAYING') {
      this.broadcaster.presence(room, member.id, 'RECONNECTED');
    }
    await this.games.syncTimers(room);
    if (hadBot) await this.returnFromBot(room, member);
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
    await this.games.syncTimers(room);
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
    room.pausedAt ??= from;
    this.broadcaster.gameChanged(room, []);
    await this.games.syncTimers(room);
  }

  async leave(room: Room, playerId: PlayerId): Promise<void> {
    const member = room.findMember(playerId);
    if (!member) return;
    await this.games.abandon(room, playerId);

    const undo = room.checkpoint();
    if (room.status === 'LOBBY') room.members = room.members.filter((item) => item.id !== playerId);
    member.hasLeft = true;
    member.socketId = null;
    // Uma mesa só de bots não tem quem a jogue.
    const isEmpty = room.people.length === 0;
    if (!isEmpty && room.hostId === playerId) room.hostId = this.nextHost(room).id;
    try {
      if (isEmpty && room.status === 'LOBBY') await this.repository.deleteRoom(room.id);
      else await this.repository.saveRoom(room);
    } catch (error) {
      undo();
      throw error;
    }
    if (isEmpty) {
      this.broadcaster.dismissSpectators(room, 'CLOSED');
      // Depois de apagar do banco: quem esperava na fila não pode reencontrá-la lá.
      this.store.remove(room);
      return;
    }
    this.broadcaster.roomChanged(room);
    this.broadcaster.presence(room, playerId, 'LEFT');
    await this.games.syncTimers(room);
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

  /** Um bot ocupa um lugar livre, já pronto. Não recebe token: ninguém pode entrar no lugar dele. */
  async addBot(room: Room, requesterId: PlayerId): Promise<void> {
    this.assertLobby(room);
    this.assertHost(room, requesterId);
    if (room.present.length >= room.settings.maxPlayers) throw new AppError('ROOM_FULL', 'Não há lugar livre para um bot.');
    const free = BOT_NAMES.filter((candidate) => !room.present.some((member) => looksLike(member.name, candidate)));
    // Um jeito de jogar que ainda não está na mesa, enquanto houver: três bots iguais são um adversário só.
    const known = room.present.filter(({ isBot }) => isBot).map((member) => styleOfBot(member.name));
    const fresh = free.filter((candidate) => !known.includes(styleOfBot(candidate)));
    const names = fresh.length > 0 ? fresh : free;
    const name = names[cryptoRng.int(names.length)]!;
    const bot = this.newMember({ name, socketId: null, isBot: true }, newToken(), room.members);
    await this.changeRoom(room, () => {
      room.members = [...room.members, bot];
    });
  }

  /**
   * Um bot joga por quem caiu. Qualquer participante pode pedir, depois do mesmo prazo de "seguir sem": antes disso a
   * pessoa costuma estar só trocando de rede. Diferente de seguir sem ela, os bens continuam dela, e voltar basta para
   * retomar o lugar.
   */
  async letBotPlay(room: Room, targetId: PlayerId): Promise<void> {
    const target = this.requireMember(room, targetId, 'Esse jogador já saiu.');
    if (room.status !== 'PLAYING' || room.game?.players[targetId]?.status !== 'ACTIVE' || target.isBot) {
      throw new AppError('NOT_ALLOWED', 'Só dá para deixar um bot no lugar de quem ainda está na partida.');
    }
    if (target.playedByBot) return;
    if (target.socketId !== null || target.disconnectedAt === null) {
      throw new AppError('NOT_ALLOWED', 'Esse jogador está conectado.');
    }
    if (Date.now() < target.disconnectedAt + this.options.abandonGraceMs) {
      throw new AppError('NOT_ALLOWED', 'Espere o prazo de reconexão terminar antes de deixar um bot no lugar.');
    }
    await this.changeRoom(room, () => {
      target.playedByBot = true;
    });
    await this.games.noteBotControl(room, targetId, true);
    await this.games.syncTimers(room);
  }

  /** A pessoa já voltou, e isso é um fato: se não der para gravar, o bot só reaparece se o servidor reiniciar sem ela. */
  private async returnFromBot(room: Room, member: Member): Promise<void> {
    await this.repository.saveRoom(room).catch((error: unknown) => logError('bot', error, room.logContext));
    await this.games.noteBotControl(room, member.id, false);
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
    if (settings.maxPlayers < room.present.length) {
      throw new AppError('NOT_ALLOWED', 'Já há mais jogadores na sala do que esse limite.');
    }
    await this.changeRoom(room, () => {
      // Mudou a regra, todos confirmam de novo: ninguém joga uma variante sem saber. Ritmo de bot e plateia não são regra.
      const rulesOf = ({ maxPlayers, timeLimitMinutes, goalPercent, rules }: RoomSettings): unknown[] => [maxPlayers, timeLimitMinutes, goalPercent, rules];
      const changesRules = !isDeepStrictEqual(rulesOf(room.settings), rulesOf(settings));
      room.settings = settings;
      if (changesRules) for (const member of room.members) member.ready = member.isBot;
    });
    if (!settings.allowsSpectators && room.spectators.size > 0) {
      this.broadcaster.dismissSpectators(room, 'SPECTATORS_OFF');
      this.broadcaster.roomChanged(room);
    }
  }

  /** O ritmo dos bots muda também no meio da partida: é quando se descobre que ele está lento ou rápido demais. */
  async updateBotPace(room: Room, playerId: PlayerId, botDelayMs: RoomSettings['botDelayMs']): Promise<void> {
    this.assertHost(room, playerId);
    if (room.settings.botDelayMs === botDelayMs) return;
    await this.changeRoom(room, () => {
      room.settings = { ...room.settings, botDelayMs };
    });
    // O bot que já esperava no ritmo antigo recomeça a contar no novo.
    await this.games.syncTimers(room);
  }

  /**
   * O nível dos bots. No meio da partida, só para quem joga sozinho com eles: com mais gente, quem hospeda poderia
   * amansá-los na hora do próprio negócio.
   */
  async updateBotLevel(room: Room, playerId: PlayerId, botLevel: RoomSettings['botLevel']): Promise<void> {
    this.assertHost(room, playerId);
    if (room.status === 'PLAYING' && room.people.length > 1) {
      throw new AppError('NOT_ALLOWED', 'Com mais de uma pessoa na mesa, o nível dos bots só muda antes de a partida começar.');
    }
    if (room.settings.botLevel === botLevel) return;
    await this.changeRoom(room, () => {
      room.settings = { ...room.settings, botLevel };
    });
  }

  /** Põe, troca ou tira a senha. Não é regra do jogo: ninguém precisa confirmar de novo, e quem já entrou fica. */
  async updatePassword(room: Room, playerId: PlayerId, password: string | null): Promise<void> {
    this.assertLobby(room);
    this.assertHost(room, playerId);
    const passwordHash = password === null ? null : await hashPassword(password);
    await this.changeRoom(room, () => {
      room.passwordHash = passwordHash;
    });
  }

  async start(room: Room, playerId: PlayerId): Promise<void> {
    this.assertLobby(room);
    this.assertHost(room, playerId);
    if (room.present.length < MIN_PLAYERS) {
      throw new AppError('NOT_ENOUGH_PLAYERS', `A partida precisa de pelo menos ${MIN_PLAYERS} jogadores.`);
    }
    const absent = room.people.find((member) => member.socketId === null);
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
      room.members = room.present.filter((member) => member.isBot || member.socketId !== null);
      for (const member of room.members) Object.assign(member, { ready: member.isBot, playedByBot: false });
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

  private newMember(
    { name, socketId, isBot = false }: { name: string; socketId: string | null; isBot?: boolean },
    token: string,
    existing: Member[],
  ): Member {
    const taken = existing.filter((member) => !member.hasLeft);
    const free = PAWNS.filter((pawn) => !taken.some((member) => member.pawn === pawn));
    return {
      id: newId(),
      name,
      color: PLAYER_COLORS.find((color) => !taken.some((member) => member.color === color))!,
      // Uma pessoa escolhe a peça dela. Bots pegam qualquer uma, para a mesa não ter sempre as mesmas.
      pawn: isBot ? free[cryptoRng.int(free.length)]! : free[0]!,
      seat: Math.max(-1, ...existing.map((member) => member.seat)) + 1,
      ready: isBot,
      isBot,
      playedByBot: false,
      tokenHash: hashToken(token),
      hasLeft: false,
      isLooking: true,
      pushTargets: [],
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
    return (room.connected[0] ?? room.people[0])!;
  }

  private scheduleHostCheck(room: Room, isRetry = false): void {
    if (room.hostTimer) clearTimeout(room.hostTimer);
    room.hostTimer = null;
    if (room.isDiscarded) return;
    room.hostTimer = setTimeout(() => {
      void room.queue.run(async () => {
        if (await this.checkHost(room, isRetry)) this.broadcaster.roomChanged(room);
      });
    }, this.options.hostGraceMs + 10);
  }

  /** Nunca lança erro: a entrada ou a queda já aconteceu, e o cargo que não pôde ser gravado passa mais tarde. */
  private async checkHost(room: Room, isRetry = false): Promise<boolean> {
    try {
      return await this.ensureHost(room);
    } catch (error) {
      if (!isRetry) logError('anfitrião', error, room.logContext);
      this.scheduleHostCheck(room, true);
      return false;
    }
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
