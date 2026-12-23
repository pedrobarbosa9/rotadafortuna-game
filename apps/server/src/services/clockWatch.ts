const BEAT_MS = 1_000;
/** Menos que isto pode ser só o servidor ocupado, e o tempo de todos continua contando. */
const JUMP_MS = 5_000;

/**
 * Percebe que a hora saltou entre uma olhada e outra: o computador dormiu e acordou, o processo ficou congelado
 * ou alguém acertou o relógio. Para os prazos, que guardam instantes, tudo isso dá no mesmo.
 */
export class ClockWatch {
  private lastSeen = Date.now();
  private readonly beat = setInterval(() => this.check(), BEAT_MS);

  /** `onJump` recebe a última hora conferida e a de agora, que pode ser anterior. */
  constructor(private readonly onJump: (from: number, to: number) => void) {}

  /**
   * Olha a hora já, sem esperar a batida. Quem vai mexer em um prazo chama antes: ao acordar, uma queda de conexão
   * ou o próprio prazo podem chegar primeiro.
   */
  check(): void {
    const from = this.lastSeen;
    const to = Date.now();
    this.lastSeen = to;
    if (Math.abs(to - from) > JUMP_MS) this.onJump(from, to);
  }

  stop(): void {
    clearInterval(this.beat);
  }
}
