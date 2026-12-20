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
  private readonly gates = new Map<string, Promise<void>>();
  private failures: { method: string; saved: boolean; reason?: string | undefined }[] = [];

  /** Demora adicional só para um método, para cruzar operações fora da ordem esperada. */
  delay(method: keyof RoomRepository, count: number): void {
    this.extra.set(method, count);
  }

  /** A próxima chamada a este método lança erro, sem gravar nada. */
  failNext(method: keyof RoomRepository, reason?: string): void {
    this.failures.push({ method, saved: false, reason });
  }

  /** Segura todas as chamadas a este método até que a função devolvida seja chamada. */
  hold(method: keyof RoomRepository): () => void {
    let release = (): void => undefined;
    this.gates.set(method, new Promise<void>((done) => (release = done)));
    return () => {
      this.gates.delete(method);
      release();
    };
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
          await this.gates.get(property);
          const failure = this.failures[0]?.method === property ? this.failures.shift() : undefined;
          const result: unknown = failure && !failure.saved ? null : await value.apply(target, args);
          if (failure) throw new Error(failure.reason ?? `Falha simulada em ${property}`);
          await turns(latency);
          return result;
        };
      },
    });
}
