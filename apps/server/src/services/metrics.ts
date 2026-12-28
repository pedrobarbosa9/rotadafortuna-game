import { Counter, Gauge, Histogram, Registry } from 'prom-client';

const SECONDS = [0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];
/** De um soluço de segundos a uma noite com o computador suspenso. */
const GAP_SECONDS = [10, 60, 300, 1_800, 7_200, 28_800];

/** O que só se sabe olhando na hora da consulta. */
export interface LiveCounts {
  sockets: number;
  roomsLoaded: number;
  roomsActive: number;
  spectators: number;
  auctions: number;
  trades: number;
}

/**
 * Números sobre o funcionamento do servidor, no formato do Prometheus. Nunca sobre quem joga: o único rótulo é o tipo
 * da ação, e nem o código nem a identificação de uma sala entram aqui. Cada servidor tem o seu registro, porque os
 * testes sobem vários no mesmo processo.
 */
export class Metrics {
  private readonly registry = new Registry();
  private readonly registers = [this.registry];
  private readonly actions = new Counter({
    name: 'rota_actions_total',
    help: 'Ações executadas, por tipo, inclusive as que o relógio provoca.',
    labelNames: ['type'],
    registers: this.registers,
  });
  private readonly actionDuration = new Histogram({
    name: 'rota_action_duration_seconds',
    help: 'Tempo entre começar a atender uma ação e publicá-la, já gravada.',
    labelNames: ['type'],
    buckets: SECONDS,
    registers: this.registers,
  });
  private readonly commitDuration = new Histogram({
    name: 'rota_db_commit_duration_seconds',
    help: 'Tempo de cada gravação de jogada no banco, com ou sem sucesso.',
    buckets: SECONDS,
    registers: this.registers,
  });
  private readonly commitFailures = this.counter('rota_db_commit_failures_total', 'Gravações de jogada que falharam.');
  readonly clockRetries = this.counter('rota_clock_retries_total', 'Vezes em que um relógio não pôde ser gravado e ficou para tentar de novo.');
  readonly reconnects = this.counter('rota_reconnects_total', 'Voltas a uma sala com o token guardado.');
  readonly clientErrors = this.counter('rota_client_errors_total', 'Avisos de tela quebrada aceitos.');
  readonly floods = this.counter('rota_flooding_connections_total', 'Conexões cortadas por mandar mensagens demais.');
  readonly slowConnections = this.counter('rota_slow_connections_total', 'Conexões fechadas por acumular mensagens que não conseguiam receber.');
  private readonly clockGap = new Histogram({
    name: 'rota_clock_gap_seconds',
    help: 'Saltos da hora do servidor: suspensão, congelamento ou acerto do relógio.',
    buckets: GAP_SECONDS,
    registers: this.registers,
  });

  private counter(name: string, help: string): Counter {
    return new Counter({ name, help, registers: this.registers });
  }

  /** Conta e cronometra uma ação que deu certo. Uma recusada não entra. */
  async action(type: string, run: () => Promise<void>): Promise<void> {
    const stop = this.actionDuration.startTimer({ type });
    await run();
    stop();
    this.actions.inc({ type });
  }

  async commit<T>(save: () => Promise<T>): Promise<T> {
    const stop = this.commitDuration.startTimer();
    try {
      return await save();
    } catch (error) {
      this.commitFailures.inc();
      throw error;
    } finally {
      stop();
    }
  }

  clockJumped(from: number, to: number): void {
    this.clockGap.observe(Math.abs(to - from) / 1_000);
  }

  /** `read` é chamado a cada consulta. */
  watch(read: () => LiveCounts): void {
    const gauge = (name: string, help: string, pick: (counts: LiveCounts) => number): void => {
      new Gauge({
        name,
        help,
        registers: this.registers,
        collect() {
          this.set(pick(read()));
        },
      });
    };
    gauge('rota_sockets_connected', 'Conexões abertas, inclusive as que ainda não entraram em uma sala.', ({ sockets }) => sockets);
    gauge('rota_rooms_loaded', 'Salas na memória. As outras estão só no banco.', ({ roomsLoaded }) => roomsLoaded);
    gauge('rota_rooms_active', 'Salas com alguém conectado.', ({ roomsActive }) => roomsActive);
    gauge('rota_spectators', 'Pessoas só assistindo.', ({ spectators }) => spectators);
    gauge('rota_auctions_active', 'Leilões em andamento nas salas da memória.', ({ auctions }) => auctions);
    gauge('rota_trades_pending', 'Propostas à espera de resposta nas salas da memória.', ({ trades }) => trades);
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
