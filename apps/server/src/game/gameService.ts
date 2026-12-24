import {
  RULESETS,
  actingPlayerId,
  applyAction,
  applySystemAction,
  createGame,
  deadlineOf,
  findInvariantViolations,
  toPublicState,
  type EngineContext,
  type EngineResult,
  type Rng,
  type SystemAction,
} from '@rota/game-engine';
import {
  STEP_CHECKED_ACTIONS,
  type GameCommand,
  type GameEvent,
  type GameSnapshot,
  type GameState,
  type PlayerId,
  type Timer,
} from '@rota/shared';
import { commandKey, type RoomRepository } from '../database/roomRepository';
import type { Broadcaster } from '../rooms/broadcaster';
import { RECENT_EVENTS, type Room } from '../rooms/room';
import type { ClockWatch } from '../services/clockWatch';
import { AppError } from '../services/errors';
import { newId } from '../services/identity';
import { logError } from '../services/log';

const MINUTE_MS = 60_000;
const HISTORY_PAGE = 80;
/** Folga para o setTimeout não disparar um instante antes do prazo. */
const DEADLINE_MARGIN_MS = 10;
/** Um relógio que não pôde ser gravado é tentado de novo: sem isso a partida ficaria parada nele. */
const CLOCK_RETRY_MS = 1_500;

/**
 * Liga o mecanismo de regras ao mundo: relógio, aleatoriedade, gravação e transmissão.
 * Todos os métodos públicos supõem que quem chama está na fila da sala.
 */
export class GameService {
  constructor(
    private readonly repository: RoomRepository,
    private readonly broadcaster: Broadcaster,
    private readonly rng: Rng,
    private readonly idleGraceMs: number,
    private readonly clock: ClockWatch,
  ) {}

  private context(): EngineContext {
    return { rng: this.rng, now: Date.now() };
  }

  async start(room: Room): Promise<void> {
    const { timeLimitMinutes, rulesetId } = room.settings;
    const { state, events } = createGame(
      {
        id: newId(),
        ruleset: RULESETS[rulesetId],
        timeLimitMs: timeLimitMinutes === null ? null : timeLimitMinutes * MINUTE_MS,
        players: room.present.map(({ id, name, color, pawn }) => ({ id, name, color, pawn })),
      },
      this.context(),
    );
    await this.repository.createGame(room.id, state, events);
    room.status = 'PLAYING';
    room.processedCommands = new Set();
    room.recentEvents = [];
    room.highlights = null;
    room.needsReconciliation = false;
    for (const member of room.members) member.waitedMs = 0;
    this.publish(room, state, events);
  }

  async act(room: Room, playerId: PlayerId, command: GameCommand): Promise<void> {
    await this.reconcileIfNeeded(room);
    const game = this.requireGame(room, command.gameId);
    const key = commandKey(playerId, command.requestId);
    // Reenvio de um comando já executado: confirma de novo, sem repetir o efeito.
    if (room.processedCommands.has(key)) return;

    if (STEP_CHECKED_ACTIONS.has(command.action.type) && command.expectedStep !== game.step) {
      throw new AppError('STALE_STEP', 'A partida avançou enquanto você clicava. Confira a mesa e tente de novo.');
    }
    const result = applyAction(game, playerId, command.action, this.context());
    await this.commit(room, result, { playerId, requestId: command.requestId });
  }

  async abandon(room: Room, playerId: PlayerId): Promise<void> {
    await this.reconcileIfNeeded(room);
    if (room.game?.players[playerId]?.status !== 'ACTIVE') return;
    await this.applySystem(room, { type: 'ABANDON', playerId });
  }

  /**
   * Chamado quando alguém conecta ou cai: pausa ou retoma os relógios conforme a presença. Nunca lança erro: estar
   * conectado é um fato, e não pode ser desfeito porque o relógio não foi gravado. Ele é acertado assim que der.
   */
  async syncTimers(room: Room): Promise<void> {
    try {
      await this.matchPresence(room);
    } catch (error) {
      this.retryClock(room, error);
    }
  }

  private async matchPresence(room: Room): Promise<void> {
    await this.reconcileIfNeeded(room);
    if (!room.game || room.status !== 'PLAYING') return;
    const synced = this.withTimers(room, { state: room.game, events: [] });
    if (synced.state !== room.game) await this.commit(room, synced, null);
    else this.schedule(room);
  }

  snapshot(room: Room): GameSnapshot | null {
    if (!room.game) return null;
    const { game, recentEvents, highlights } = room;
    return { state: toPublicState(game), recentEvents, highlights, idleAt: this.idleAt(room), serverNow: Date.now() };
  }

  /**
   * A partir de quando a mesa pode seguir sem a pessoa conectada que precisa agir. Só o que ela mesma faz zera a
   * conta, e a espera soma de um turno para o outro: no modo com tempo o jogo conclui o turno sozinho, e quem
   * deixou o aparelho ligado e saiu custaria um prazo inteiro por rodada até o fim.
   */
  idleAt(room: Room): number | null {
    const { waiting } = room;
    if (!waiting || !room.isConnected(waiting.playerId)) return null;
    return waiting.since + Math.max(0, this.idleGraceMs - room.findMember(waiting.playerId)!.waitedMs);
  }

  /** Quem volta à sala está presente de novo. Devolve true se a mesa esperava por essa pessoa. */
  restartWaiting(room: Room, playerId: PlayerId): boolean {
    room.findMember(playerId)!.waitedMs = 0;
    if (!room.game || actingPlayerId(room.game) !== playerId) return false;
    room.waiting = { playerId, since: Date.now() };
    return true;
  }

  private trackWaiting(room: Room, actorId: PlayerId | null): void {
    const now = Date.now();
    const { waiting } = room;
    const awaited = waiting && room.findMember(waiting.playerId);
    if (awaited) awaited.waitedMs += now - waiting.since;
    const actor = actorId && room.findMember(actorId);
    if (actor) actor.waitedMs = 0;
    const next = room.game && actingPlayerId(room.game);
    room.waiting = next ? { playerId: next, since: now } : null;
  }

  async history(room: Room, beforeSeq: number): Promise<GameEvent[]> {
    return room.game ? this.repository.eventsBefore(room.game.id, beforeSeq, HISTORY_PAGE) : [];
  }

  private requireGame(room: Room, gameId: string): GameState {
    if (!room.game || room.game.id !== gameId) {
      throw new AppError('NOT_ALLOWED', 'Essa partida não está em andamento nesta sala.');
    }
    return room.game;
  }

  private async applySystem(room: Room, action: SystemAction): Promise<void> {
    if (!room.game) return;
    await this.commit(room, applySystemAction(room.game, action, this.context()), null);
  }

  /** Grava primeiro, publica depois: ninguém vê uma jogada que o banco não confirmou. */
  private async commit(
    room: Room,
    result: EngineResult,
    command: { playerId: PlayerId; requestId: string } | null,
  ): Promise<void> {
    const { state, events } = this.withTimers(room, result);
    const problems = findInvariantViolations(state);
    if (problems.length > 0) {
      throw new Error(`Transição recusada na partida ${state.id}: ${problems.join('; ')}`);
    }
    const key = command && commandKey(command.playerId, command.requestId);
    try {
      await this.repository.saveTransition(room.id, room.game!.version, state, events, command);
    } catch (error) {
      // Um erro não garante que nada foi gravado: a confirmação pode ter se perdido no caminho.
      room.needsReconciliation = true;
      await this.reconcileIfNeeded(room);
      if (key && room.processedCommands.has(key)) return;
      throw error;
    }
    if (key) room.processedCommands.add(key);
    await this.prepareHighlights(room, state);
    this.publish(room, state, events, command?.playerId);
  }

  /**
   * Com o fim já gravado, escolhe os destaques entre todos os eventos da partida. Quem atualizou a
   * página perto do fim só tem os últimos, e veria uma lista mais curta que a dos outros. A vitória não
   * espera por isto: se a leitura falhar, cada tela mostra o que tem.
   */
  private async prepareHighlights(room: Room, state: GameState): Promise<void> {
    if (state.phase !== 'GAME_OVER') return;
    try {
      room.highlights = await this.repository.highlights(state.id);
    } catch (error) {
      logError('destaques', error, { room: room.id, game: state.id });
    }
  }

  /**
   * Depois de uma gravação incerta, o banco diz o que vale. Se ele estiver à frente, a memória
   * adota o que está lá e todos recebem; se não, nada aconteceu e a partida segue de onde estava.
   */
  private async reconcileIfNeeded(room: Room): Promise<void> {
    if (!room.needsReconciliation || !room.game) return;
    const { id, version, eventSeq } = room.game;
    const { state, commands } = await this.repository.readGame(id);
    if (state.version !== version) {
      const recent = await this.repository.eventsBefore(id, state.eventSeq + 1, RECENT_EVENTS);
      room.processedCommands = commands;
      await this.prepareHighlights(room, state);
      this.publish(
        room,
        state,
        recent.filter((event) => event.seq > eventSeq),
      );
    }
    room.needsReconciliation = false;
  }

  private publish(room: Room, state: GameState, events: GameEvent[], actorId: PlayerId | null = null): void {
    const finished = state.phase === 'GAME_OVER' && room.status !== 'FINISHED';
    room.game = state;
    room.recentEvents = [...room.recentEvents, ...events].slice(-RECENT_EVENTS);
    room.lastActivityAt = Date.now();
    this.trackWaiting(room, actorId);
    if (finished) room.status = 'FINISHED';
    this.broadcaster.gameChanged(room, events);
    if (finished) this.broadcaster.roomChanged(room);
    this.schedule(room);
  }

  /**
   * O relógio da partida e o prazo da decisão só correm enquanto quem precisa decidir está presente. O do leilão
   * corre enquanto houver alguém conectado, porque não dar lance nunca prejudica o ausente.
   */
  private withTimers(room: Room, result: EngineResult): EngineResult {
    const { state, events } = result;
    const anyone = room.connected.length > 0;
    const acting = actingPlayerId(state);
    const clockRunning = anyone && (acting === null || room.isConnected(acting));
    const isOff = (timer: Timer | undefined | null, running: boolean): boolean =>
      Boolean(timer) && (timer!.runningSince !== null) !== running;
    if (!isOff(state.clock, clockRunning) && !isOff(state.turnTimer, clockRunning) && !isOff(state.auction?.timer, anyone)) {
      return result;
    }

    const synced = applySystemAction(state, { type: 'SET_TIMERS', clockRunning, auctionRunning: anyone }, this.context());
    return { state: synced.state, events: [...events, ...synced.events] };
  }

  private schedule(room: Room): void {
    room.clockFailure = null;
    const deadline = this.nextDeadline(room);
    this.arm(room, deadline === null ? null : Math.max(0, deadline - Date.now()) + DEADLINE_MARGIN_MS);
  }

  /** Só um alarme por sala. `null` apenas desliga o que houver. */
  private arm(room: Room, delayMs: number | null): void {
    if (room.deadlineTimer) clearTimeout(room.deadlineTimer);
    room.deadlineTimer = null;
    if (delayMs === null || room.isDiscarded) return;
    room.deadlineTimer = setTimeout(() => {
      this.clock.check();
      room.queue.run(() => this.onDeadline(room)).catch((error: unknown) => this.retryClock(room, error));
    }, delayMs);
  }

  /** Com o banco fora do ar por horas, cada sala registraria milhares de falhas iguais: vai para o log só a primeira. */
  private retryClock(room: Room, error: unknown): void {
    const failure = String(error);
    if (failure !== room.clockFailure) logError('relógio', error, { room: room.id, game: room.game?.id });
    room.clockFailure = failure;
    this.arm(room, CLOCK_RETRY_MS);
  }

  private nextDeadline(room: Room): number | null {
    const { game } = room;
    if (!game || game.phase === 'GAME_OVER') return null;
    const deadlines = [game.clock, game.turnTimer, game.auction?.timer]
      .map((timer) => (timer ? deadlineOf(timer) : null))
      .filter((value): value is number => value !== null);
    return deadlines.length > 0 ? Math.min(...deadlines) : null;
  }

  private async onDeadline(room: Room): Promise<void> {
    if (room.isDiscarded) return;
    // Uma queda ou volta pode não ter sido gravada: o prazo de quem está fora não pode vencer.
    await this.matchPresence(room);
    if (room.status !== 'PLAYING') return this.schedule(room);
    const isDue = (timer: GameState['clock'] | undefined): boolean => {
      const deadline = timer ? deadlineOf(timer) : null;
      return deadline !== null && Date.now() >= deadline;
    };
    if (isDue(room.game?.clock)) return this.applySystem(room, { type: 'TIME_UP' });
    if (isDue(room.game?.auction?.timer)) return this.applySystem(room, { type: 'AUCTION_TIMEOUT' });
    if (isDue(room.game?.turnTimer)) return this.applySystem(room, { type: 'TURN_TIMEOUT' });
    this.schedule(room);
  }
}
