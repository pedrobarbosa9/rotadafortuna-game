/**
 * Executa tarefas assíncronas uma por vez, na ordem de chegada. Cada sala tem a sua, então
 * duas ações simultâneas nunca leem o mesmo estado nem se sobrepõem na gravação.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T> | T): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
