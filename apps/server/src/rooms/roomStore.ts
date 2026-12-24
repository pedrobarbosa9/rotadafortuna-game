import type { RoomRepository } from '../database/roomRepository';
import type { ClockWatch } from '../services/clockWatch';
import { AppError } from '../services/errors';
import { logError } from '../services/log';
import type { Room } from './room';

const DISCARDED = Symbol('sala descartada');

/** Salas em memória, carregadas do banco sob demanda. É o que permite retomar após um reinício. */
export class RoomStore {
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room | null>>();

  constructor(
    private readonly repository: RoomRepository,
    private readonly clock: ClockWatch,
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
        .catch((error: unknown) => logError('relógio', error, { room: room.id }));
    }
  }

  private async get(code: string): Promise<Room> {
    const room = this.rooms.get(code) ?? (await this.load(code));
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
          if (room) this.rooms.set(code, room);
          return room;
        })
        .finally(() => this.loading.delete(code));
      this.loading.set(code, pending);
    }
    return pending;
  }

  /** Como a sala aparece no log. Só as que estão na memória: procurar no banco para isso não vale a pena. */
  idOf(code: string | undefined): string | undefined {
    return code === undefined ? undefined : this.rooms.get(code)?.id;
  }

  add(room: Room): void {
    this.rooms.set(room.code, room);
  }

  /** Só pode ser chamado de dentro da fila da sala. */
  remove(room: Room): void {
    room.isDiscarded = true;
    room.stopTimers();
    this.rooms.delete(room.code);
  }

  connectedMembers(): number {
    return [...this.rooms.values()].reduce((total, room) => total + room.connected.length, 0);
  }

  /** Libera memória de salas vazias. O estado delas já está salvo e volta quando alguém retornar. */
  evictIdle(idleMs: number): void {
    const isIdle = (room: Room): boolean =>
      room.connected.length === 0 && room.lastActivityAt < Date.now() - idleMs;
    for (const room of this.rooms.values()) {
      if (!isIdle(room)) continue;
      // Alguém pode estar voltando agora mesmo: decide de novo quando chegar a vez na fila.
      void room.queue.run(() => {
        if (isIdle(room)) this.remove(room);
      });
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
        if (room.status !== 'LOBBY' || room.connected.length > 0) return;
        await this.repository.deleteRoom(room.id);
        this.remove(room);
      });
    }
  }

  /**
   * Espera o que já está nas filas terminar de gravar e descarta as salas. O descarte entra na fila
   * como última tarefa: depois dele nenhum prazo volta a ser agendado.
   */
  async close(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => room.queue.run(() => this.remove(room))));
  }
}
