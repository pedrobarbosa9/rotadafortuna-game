const nextTurn = (): Promise<void> => new Promise((done) => setImmediate(done));

/**
 * Executa tarefas assíncronas uma por vez, na ordem de chegada. Cada sala tem a sua, então
 * duas ações simultâneas nunca leem o mesmo estado nem se sobrepõem na gravação.
 *
 * Entre uma tarefa e outra o laço de eventos dá uma volta: a resposta da primeira sai antes de
 * qualquer aviso da segunda. Sem isso, quem retoma a sala receberia um retrato já vencido.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T> | T): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.catch(() => undefined).then(nextTurn);
    return result;
  }
}
