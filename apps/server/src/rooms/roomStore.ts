import type { RoomRepository } from '../database/roomRepository';
import { AppError } from '../services/errors';
import type { Room } from './room';

/** Salas em memória, carregadas do banco sob demanda. É o que permite retomar após um reinício. */
export class RoomStore {
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room | null>>();

  constructor(private readonly repository: RoomRepository) {}

  async get(code: string): Promise<Room> {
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

  add(room: Room): void {
    this.rooms.set(room.code, room);
  }

  remove(room: Room): void {
    room.stopTimers();
    this.rooms.delete(room.code);
  }

  /** Libera memória de salas vazias. O estado delas já está salvo e volta quando alguém retornar. */
  evictIdle(idleMs: number): void {
    const cutoff = Date.now() - idleMs;
    for (const room of this.rooms.values()) {
      if (room.connected.length === 0 && room.lastActivityAt < cutoff) this.remove(room);
    }
  }

  async close(): Promise<void> {
    const rooms = [...this.rooms.values()];
    await Promise.all(rooms.map((room) => room.queue.run(() => undefined)));
    for (const room of rooms) room.stopTimers();
  }
}
