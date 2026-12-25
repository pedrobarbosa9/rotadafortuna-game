/**
 * A diferença entre a hora do servidor e a deste aparelho. Ninguém a conhece ao certo, porque toda mensagem demora um
 * tanto para chegar, mas cada uma prova algo:
 *
 * - um aviso do servidor saiu antes de chegar, então a hora dele é pelo menos a que o aviso traz;
 * - a resposta a uma pergunta saiu depois da pergunta, então a hora dele é no máximo a que traz.
 *
 * O que todas dizem juntas é um intervalo, que só encolhe, e o palpite é o meio dele. Confiar só na última mensagem
 * faria o relógio do leilão mostrar tempo a mais sempre que uma atrasasse na rede.
 */
export class ServerClock {
  private least = -Infinity;
  private most = Infinity;

  /** Um aviso que o servidor mandou por conta própria. */
  hear(serverNow: number, receivedAt: number): void {
    this.narrow(serverNow - receivedAt, Infinity);
  }

  /** A resposta a uma pergunta feita em `askedAt`. */
  measure(askedAt: number, serverNow: number, receivedAt: number): void {
    this.narrow(serverNow - receivedAt, serverNow - askedAt);
  }

  get offset(): number {
    if (this.least === -Infinity) return 0;
    return this.most === Infinity ? this.least : (this.least + this.most) / 2;
  }

  private narrow(least: number, most: number): void {
    const [low, high] = [Math.max(this.least, least), Math.min(this.most, most)];
    // As provas se contradizem: alguém acertou um dos dois relógios, ou eles se afastaram aos poucos. Vale a mais nova.
    [this.least, this.most] = low > high ? [least, most] : [low, high];
  }
}
