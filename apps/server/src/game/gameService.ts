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
  STEP_BOUND_ACTIONS,
  type GameCommand,
  type GameEvent,
  type GameSnapshot,
  type GameState,
  type PlayerId,
} from '@rota/shared';
import type { RoomRepository } from '../database/roomRepository';
import type { Broadcaster } from '../rooms/broadcaster';
import { RECENT_EVENTS, type Room } from '../rooms/room';
import { AppError } from '../services/errors';
import { newId } from '../services/identity';

const MINUTE_MS = 60_000;
const HISTORY_PAGE = 80;
/** Folga para o setTimeout não disparar um instante antes do prazo. */
const DEADLINE_MARGIN_MS = 10;

/**
 * Liga o mecanismo de regras ao mundo: relógio, aleatoriedade, gravação e transmissão.
 * Todos os métodos públicos supõem que quem chama está na fila da sala.
 */
export class GameService {
  constructor(
    private readonly repository: RoomRepository,
    private readonly broadcaster: Broadcaster,
    private readonly rng: Rng,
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
    room.processedCommands.clear();
    room.recentEvents = [];
    this.publish(room, state, events);
  }

  async act(room: Room, playerId: PlayerId, command: GameCommand): Promise<void> {
    const game = this.requireGame(room, command.gameId);
    const key = `${playerId}:${command.requestId}`;
    // Reenvio de um comando já executado: confirma de novo, sem repetir o efeito.
    if (room.processedCommands.has(key)) return;

    if (STEP_BOUND_ACTIONS.has(command.action.type) && command.expectedStep !== game.step) {
      throw new AppError('STALE_STEP', 'A partida avançou enquanto você clicava. Confira a mesa e tente de novo.');
    }
    const result = applyAction(game, playerId, command.action, this.context());
    await this.commit(room, result, { playerId, requestId: command.requestId });
    room.processedCommands.add(key);
  }

  async abandon(room: Room, playerId: PlayerId): Promise<void> {
    if (room.game?.players[playerId]?.status !== 'ACTIVE') return;
    await this.applySystem(room, { type: 'ABANDON', playerId });
  }

  /** Chamado quando alguém conecta ou cai: pausa ou retoma os relógios conforme a presença. */
  async syncTimers(room: Room): Promise<void> {
    if (!room.game || room.status !== 'PLAYING') return;
    const synced = this.withTimers(room, { state: room.game, events: [] });
    if (synced.state !== room.game) await this.commit(room, synced, null);
    else this.schedule(room);
  }

  snapshot(room: Room): GameSnapshot | null {
    if (!room.game) return null;
    return { state: toPublicState(room.game), recentEvents: room.recentEvents, serverNow: Date.now() };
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
    await this.repository.saveTransition(room.id, room.game!.version, state, events, command);
    this.publish(room, state, events);
  }

  private publish(room: Room, state: GameState, events: GameEvent[]): void {
    const finished = state.phase === 'GAME_OVER' && room.status !== 'FINISHED';
    room.game = state;
    room.recentEvents = [...room.recentEvents, ...events].slice(-RECENT_EVENTS);
    room.lastActivityAt = Date.now();
    if (finished) room.status = 'FINISHED';
    this.broadcaster.gameChanged(room, events);
    if (finished) this.broadcaster.roomChanged(room);
    this.schedule(room);
  }

  /**
   * O relógio da partida só corre enquanto quem precisa decidir está presente. O do leilão
   * corre enquanto houver alguém conectado, porque não dar lance nunca prejudica o ausente.
   */
  private withTimers(room: Room, result: EngineResult): EngineResult {
    const { state, events } = result;
    const anyone = room.connected.length > 0;
    const acting = actingPlayerId(state);
    const clockRunning = anyone && (acting === null || room.isConnected(acting));
    const clockMismatch = state.clock !== null && (state.clock.runningSince !== null) !== clockRunning;
    const auctionMismatch = state.auction !== null && (state.auction.timer.runningSince !== null) !== anyone;
    if (!clockMismatch && !auctionMismatch) return result;

    const synced = applySystemAction(state, { type: 'SET_TIMERS', clockRunning, auctionRunning: anyone }, this.context());
    return { state: synced.state, events: [...events, ...synced.events] };
  }

  private schedule(room: Room): void {
    if (room.deadlineTimer) clearTimeout(room.deadlineTimer);
    room.deadlineTimer = null;
    const deadline = this.nextDeadline(room);
    if (deadline === null) return;
    const delay = Math.max(0, deadline - Date.now()) + DEADLINE_MARGIN_MS;
    room.deadlineTimer = setTimeout(() => {
      room.queue.run(() => this.onDeadline(room)).catch((error) => console.error('[prazo]', error));
    }, delay);
  }

  private nextDeadline(room: Room): number | null {
    const { game } = room;
    if (!game || game.phase === 'GAME_OVER') return null;
    const deadlines = [game.clock, game.auction?.timer]
      .map((timer) => (timer ? deadlineOf(timer) : null))
      .filter((value): value is number => value !== null);
    return deadlines.length > 0 ? Math.min(...deadlines) : null;
  }

  private async onDeadline(room: Room): Promise<void> {
    const isDue = (timer: GameState['clock'] | undefined): boolean => {
      const deadline = timer ? deadlineOf(timer) : null;
      return deadline !== null && Date.now() >= deadline;
    };
    if (isDue(room.game?.clock)) return this.applySystem(room, { type: 'TIME_UP' });
    if (isDue(room.game?.auction?.timer)) return this.applySystem(room, { type: 'AUCTION_TIMEOUT' });
    this.schedule(room);
  }
}
