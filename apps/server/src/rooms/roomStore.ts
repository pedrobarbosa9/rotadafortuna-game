import type { RoomRepository } from '../database/roomRepository';
import type { ClockWatch } from '../services/clockWatch';
import { AppError } from '../services/errors';
import { logError, type LogContext } from '../services/log';
import type { LiveCounts } from '../services/metrics';
import type { Room } from './room';

const DISCARDED = Symbol('sala descartada');

/**
 * Salas em memória, carregadas do banco sob demanda. É o que permite retomar após um reinício. O `Map` fica na ordem
 * de uso, da esquecida há mais tempo à mais recente.
 */
export class RoomStore {
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room | null>>();

  constructor(
    private readonly repository: RoomRepository,
    private readonly clock: ClockWatch,
    private readonly maxLoaded: number,
  ) {}

  /**
   * Executa uma tarefa na fila da sala. É o único caminho para ler ou mudar uma sala: se ela for
   * descartada enquanto a tarefa espera a vez, a tarefa recomeça com a versão vigente, e nunca
   * trabalha em uma cópia que mais ninguém vê.
   */
  async run<T>(code: string, task: (room: Room) => Promise<T> | T): Promise<T> {
    this.clock.check();
    for (;;) {
      const room = await this.get(code);
      const outcome = await room.queue.run(async () =>
        room.isDiscarded ? DISCARDED : { value: await task(room) },
      );
      if (outcome !== DISCARDED) return outcome.value;
    }
  }

  /** Uma tarefa em cada sala da memória, na fila dela. As que estão só no banco já têm os relógios parados. */
  inEveryRoom(task: (room: Room) => Promise<void>): void {
    for (const room of this.rooms.values()) {
      room.queue
        .run(() => (room.isDiscarded ? undefined : task(room)))
        .catch((error: unknown) => logError('relógio', error, room.logContext));
    }
  }

  private async get(code: string): Promise<Room> {
    const known = this.rooms.get(code);
    if (known) {
      this.rooms.delete(code);
      this.rooms.set(code, known);
      return known;
    }
    const room = await this.load(code);
    if (!room) {
      throw new AppError('ROOM_NOT_FOUND', 'Não encontramos uma sala com esse código. Confira e tente de novo.');
    }
    return room;
  }

  /** Pedidos simultâneos pela mesma sala compartilham um único carregamento. */
  private load(code: string): Promise<Room | null> {
    let pending = this.loading.get(code);
    if (!pending) {
      pending = this.repository
        .loadRoom(code)
        .then((room) => {
          if (room) this.add(room);
          return room;
        })
        .finally(() => this.loading.delete(code));
      this.loading.set(code, pending);
    }
    return pending;
  }

  /** Como a sala aparece no log. Só as que estão na memória: procurar no banco para isso não vale a pena. */
  logContextOf(code: string | undefined): LogContext {
    return (code !== undefined && this.rooms.get(code)?.logContext) || {};
  }

  add(room: Room): void {
    this.rooms.set(room.code, room);
    this.evictExcess(room);
  }

  /**
   * Solta as salas vazias usadas há mais tempo quando a memória passa do limite: abrir convites em sequência não pode
   * enchê-la. Uma sala com alguém conectado fica, mesmo que isso passe do limite.
   */
  private evictExcess(newest: Room): void {
    let excess = this.rooms.size - this.maxLoaded;
    const isEmpty = (room: Room): boolean => room.isEmpty;
    for (const room of this.rooms.values()) {
      if (excess <= 0) return;
      if (room === newest || !isEmpty(room)) continue;
      excess -= 1;
      void this.evictIf(room, isEmpty);
    }
  }

  /** Alguém pode estar voltando agora mesmo: decide de novo quando chegar a vez na fila. */
  private evictIf(room: Room, condition: (room: Room) => boolean): Promise<void> {
    return room.queue.run(() => {
      if (!room.isDiscarded && condition(room)) this.remove(room);
    });
  }

  /** Só pode ser chamado de dentro da fila da sala. */
  remove(room: Room): void {
    room.isDiscarded = true;
    room.stopTimers();
    this.rooms.delete(room.code);
  }

  /** Só para as métricas. */
  liveCounts(): Omit<LiveCounts, 'sockets'> {
    const rooms = [...this.rooms.values()];
    const games = rooms.flatMap(({ game }) => (game && game.phase !== 'GAME_OVER' ? [game] : []));
    return {
      roomsLoaded: rooms.length,
      roomsActive: rooms.filter((room) => room.connected.length > 0).length,
      spectators: rooms.reduce((total, room) => total + room.spectators.size, 0),
      auctions: games.filter(({ auction }) => auction !== null).length,
      trades: games.reduce((total, { trades }) => total + trades.length, 0),
    };
  }

  connectedMembers(): number {
    return [...this.rooms.values()].reduce((total, room) => total + room.connected.length, 0);
  }

  /** Libera memória de salas vazias. O estado delas já está salvo e volta quando alguém retornar. */
  evictIdle(idleMs: number): void {
    const isIdle = (room: Room): boolean =>
      room.isEmpty && room.lastActivityAt < Date.now() - idleMs;
    for (const room of this.rooms.values()) {
      if (isIdle(room)) void this.evictIf(room, isIdle);
    }
  }

  /**
   * Apaga salas em que nenhuma partida começou e em que ninguém mexe há tempo demais. As que estão na memória
   * ficam: há alguém nelas, ou houve há pouco. Vazias, `evictIdle` as solta e a próxima limpeza as apaga.
   */
  async expireLobbies(olderThanMs: number): Promise<void> {
    for (const code of await this.repository.lobbiesUntouchedSince(new Date(Date.now() - olderThanMs))) {
      if (this.rooms.has(code)) continue;
      await this.run(code, async (room) => {
        // Alguém pode ter voltado entre a consulta e a vez na fila.
        if (room.status !== 'LOBBY' || !room.isEmpty) return;
        await this.repository.deleteRoom(room.id);
        this.remove(room);
      });
    }
  }

  /**
   * Apaga as salas em que ninguém mexe há tempo demais, com as partidas delas. Uma com gente dentro fica: apagada por
   * baixo de quem está nela, a próxima jogada falharia. As outras que estão na memória saem dela junto, na própria
   * fila, para quem voltar nesse instante não reencontrar uma sala que o banco já não tem.
   */
  async expireRooms(olderThanMs: number): Promise<void> {
    const cutoff = new Date(Date.now() - olderThanMs);
    const loadedIds = (): string[] => [...this.rooms.values()].map(({ id }) => id);
    const untouched = await this.repository.untouchedAmong(loadedIds(), cutoff);
    for (const room of [...this.rooms.values()].filter(({ id }) => untouched.has(id))) {
      await room.queue.run(async () => {
        if (room.isDiscarded || !room.isEmpty) return;
        await this.repository.deleteRoom(room.id);
        this.remove(room);
      });
    }
    await this.repository.deleteStaleRooms(cutoff, loadedIds());
  }

  /**
   * Espera o que já está nas filas terminar de gravar e descarta as salas. O descarte entra na fila
   * como última tarefa: depois dele nenhum prazo volta a ser agendado.
   */
  async close(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => room.queue.run(() => this.remove(room))));
  }
}
