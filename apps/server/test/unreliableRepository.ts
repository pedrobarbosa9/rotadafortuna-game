import type { RoomRepository } from '../src/database/roomRepository';
import { turns } from './harness';

/**
 * Banco com defeitos escolhidos pelo teste. O SQLite local grava sem ceder o laço de eventos, o
 * que esconde disputas que um banco pela rede mostraria. Aqui cada operação demora e pode falhar.
 */
export class UnreliableDatabase {
  /** Voltas do laço de eventos antes e depois de cada operação. */
  latency = 0;
  private readonly extra = new Map<string, number>();
  private failures: { method: string; saved: boolean }[] = [];

  /** Demora adicional só para um método, para cruzar operações fora da ordem esperada. */
  delay(method: keyof RoomRepository, count: number): void {
    this.extra.set(method, count);
  }

  /** A próxima chamada a este método lança erro, sem gravar nada. */
  failNext(method: keyof RoomRepository): void {
    this.failures.push({ method, saved: false });
  }

  /** A próxima chamada grava de verdade, mas a confirmação se perde: o servidor recebe um erro. */
  loseNextReply(method: keyof RoomRepository): void {
    this.failures.push({ method, saved: true });
  }

  wrap = (repository: RoomRepository): RoomRepository =>
    new Proxy(repository, {
      get: (target, property: string) => {
        const value = Reflect.get(target, property) as unknown;
        if (typeof value !== 'function') return value;
        return async (...args: unknown[]) => {
          const latency = this.latency + (this.extra.get(property) ?? 0);
          await turns(latency);
          const failure = this.failures[0]?.method === property ? this.failures.shift() : undefined;
          const result: unknown = failure && !failure.saved ? null : await value.apply(target, args);
          if (failure) throw new Error(`Falha simulada em ${property}`);
          await turns(latency);
          return result;
        };
      },
    });
}
