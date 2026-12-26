import {
  OfferMemory,
  actingPlayerId,
  activePlayers,
  applyAction,
  applySystemAction,
  createGame,
  createRuleset,
  deadlineOf,
  findInvariantViolations,
  recordDraws,
  toPublicState,
  worthGoalOf,
  type EngineContext,
  type EngineResult,
  type Rng,
  type SystemAction,
} from '@rota/game-engine';
import {
  STEP_CHECKED_ACTIONS,
  type GameAction,
  type GameCommand,
  type GameEvent,
  type GameSnapshot,
  type GameState,
  type PlayerId,
  type Replay,
  type ReplayStep,
  type Timer,
} from '@rota/shared';
import { commandKey, type RoomRepository, type VersionedStep } from '../database/roomRepository';
import type { Broadcaster } from '../rooms/broadcaster';
import { RECENT_EVENTS, type Room } from '../rooms/room';
import type { ClockWatch } from '../services/clockWatch';
import { AppError } from '../services/errors';
import { newId } from '../services/identity';
import { logError } from '../services/log';
import type { Metrics } from '../services/metrics';
import type { TableNotices } from './tableNotices';
import { BotPlayer } from './botPlayer';

const MINUTE_MS = 60_000;
const HISTORY_PAGE = 80;
/** Folga para o setTimeout não disparar um instante antes do prazo. */
const DEADLINE_MARGIN_MS = 10;
/** Um relógio que não pôde ser gravado é tentado de novo: sem isso a partida ficaria parada nele. */
const CLOCK_RETRY_MS = 1_500;

/** O resultado das regras e, junto, como repeti-lo. */
interface Transition extends EngineResult {
  steps: VersionedStep[];
}

type StepAuthor = { by: PlayerId; action: GameAction } | { by: null; action: SystemAction };

/**
 * Liga o mecanismo de regras ao mundo: relógio, aleatoriedade, gravação e transmissão.
 * Todos os métodos públicos supõem que quem chama está na fila da sala.
 */
export class GameService {
  private readonly bots: BotPlayer;

  constructor(
    private readonly repository: RoomRepository,
    private readonly broadcaster: Broadcaster,
    private readonly rng: Rng,
    private readonly idleGraceMs: number,
    private readonly clock: ClockWatch,
    private readonly metrics: Metrics,
    private readonly notices: TableNotices,
    botPace: number,
  ) {
    this.bots = new BotPlayer(
      rng,
      botPace,
      (room, { playerId, action }) => this.act(room, playerId, { gameId: room.game!.id, requestId: newId(), expectedStep: room.game!.step, action }),
      (room, playerId, reaction) => this.broadcaster.reacted(room, playerId, reaction),
    );
  }

  /** Executa as regras com a hora e o sorteio de verdade, e anota os dois. */
  private transition(state: GameState, author: StepAuthor): Transition {
    const { rng, draws } = recordDraws(this.rng);
    const context: EngineContext = { rng, now: Date.now() };
    const result =
      author.by === null ? applySystemAction(state, author.action, context) : applyAction(state, author.by, author.action, context);
    // Com a partida terminada, as regras devolvem o mesmo estado: não há passo a guardar.
    if (result.state === state) return { ...result, steps: [] };
    const step = { ...author, at: context.now, draws } as ReplayStep;
    return { ...result, steps: [{ version: result.state.version, step }] };
  }

  async start(room: Room): Promise<void> {
    const { timeLimitMinutes, rules } = room.settings;
    const { rng, draws } = recordDraws(this.rng);
    const now = Date.now();
    const timeLimitMs = timeLimitMinutes === null ? null : timeLimitMinutes * MINUTE_MS;
    const worthGoal = worthGoalOf(room.settings);
    const players = room.present.map(({ id, name, color, pawn }) => ({ id, name, color, pawn }));
    const { state, events } = createGame({ id: newId(), ruleset: createRuleset(rules), timeLimitMs, worthGoal, players }, { rng, now });
    await this.repository.createGame(room.id, state, events, { rules, timeLimitMs, worthGoal, players, at: now, draws });
    room.status = 'PLAYING';
    room.processedCommands = new Set();
    room.recentEvents = [];
    room.highlights = null;
    room.needsReconciliation = false;
    room.pausedAt = null;
    for (const member of room.members) member.waitedMs = 0;
    room.botFailures = 0;
    room.botOffers = new OfferMemory();
    this.publish(room, state, events);
  }

  /** Anota no histórico que um bot assumiu ou devolveu um lugar. Se não der para gravar, a troca vale do mesmo jeito. */
  async noteBotControl(room: Room, playerId: PlayerId, isOn: boolean): Promise<void> {
    if (room.status !== 'PLAYING' || room.game?.players[playerId]?.status !== 'ACTIVE') return;
    try {
      await this.reconcileIfNeeded(room);
      await this.applySystem(room, { type: 'BOT_CONTROL', playerId, isOn });
    } catch (error) {
      logError('bot', error, room.logContext);
    }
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
    await this.metrics.action(command.action.type, () => {
      const transition = this.transition(game, { by: playerId, action: command.action });
      return this.commit(room, transition, { playerId, requestId: command.requestId });
    });
  }

  /**
   * Só restam bots: quem saiu pode parar de assistir e ver o resultado. Um bot propõe e os outros concordam, pela regra
   * de sempre. Com alguém ainda na partida não vale, nem com um bot no lugar: a pessoa pode voltar.
   */
  async endForBots(room: Room): Promise<void> {
    await this.reconcileIfNeeded(room);
    const { game } = room;
    if (!game || room.status !== 'PLAYING') throw new AppError('NOT_ALLOWED', 'Não há partida em andamento nesta sala.');
    const playing = activePlayers(game);
    if (!playing.every(({ id }) => room.findMember(id)?.isBot)) {
      throw new AppError('NOT_ALLOWED', 'Ainda há gente na partida. Só quem joga pode propor o fim.');
    }
    if (game.ending) return;
    await this.commit(room, this.transition(game, { by: playing[0]!.id, action: { type: 'PROPOSE_END' } }), null);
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
    const synced = this.withTimers(room, { state: room.game, events: [], steps: [] });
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
   * deixou o aparelho ligado e saiu custaria um prazo inteiro por rodada até o fim. Null também na mesa que escolheu
   * esperar por quem está parado.
   */
  idleAt(room: Room): number | null {
    const { waiting, settings } = room;
    if (!waiting || !room.isConnected(waiting.playerId)) return null;
    // Com relógio, sempre: do contrário uma pessoa parada gastaria o tempo da mesa inteira.
    if (settings.timeLimitMinutes === null && !settings.rules.skipsIdle) return null;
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

  /** Antes do fim, os sorteios diriam a ordem das cartas que ainda vão sair. */
  async replay(room: Room): Promise<Replay> {
    if (room.game?.phase !== 'GAME_OVER') {
      throw new AppError('NOT_ALLOWED', 'O replay fica pronto quando a partida termina.');
    }
    const replay = await this.repository.readReplay(room.game.id);
    if (!replay) throw new AppError('NOT_ALLOWED', 'Esta partida começou em uma versão do jogo que ainda não guardava o replay.');
    return replay;
  }

  private requireGame(room: Room, gameId: string): GameState {
    if (!room.game || room.game.id !== gameId) {
      throw new AppError('NOT_ALLOWED', 'Essa partida não está em andamento nesta sala.');
    }
    return room.game;
  }

  private async applySystem(room: Room, action: SystemAction): Promise<void> {
    const { game } = room;
    if (!game) return;
    await this.metrics.action(action.type, () => this.commit(room, this.transition(game, { by: null, action }), null));
  }

  /** Grava primeiro, publica depois: ninguém vê uma jogada que o banco não confirmou. */
  private async commit(
    room: Room,
    transition: Transition,
    command: { playerId: PlayerId; requestId: string } | null,
  ): Promise<void> {
    const { state, events, steps } = this.withTimers(room, transition);
    if (steps[0] && room.pausedAt !== null) steps[0].step.pausedAt = room.pausedAt;
    const problems = findInvariantViolations(state);
    if (problems.length > 0) {
      throw new Error(`Transição recusada na partida ${state.id}: ${problems.join('; ')}`);
    }
    const key = command && commandKey(command.playerId, command.requestId);
    try {
      await this.metrics.commit(() => this.repository.saveTransition(room.id, room.game!.version, state, events, command, steps));
    } catch (error) {
      // Um erro não garante que nada foi gravado: a confirmação pode ter se perdido no caminho.
      room.needsReconciliation = true;
      await this.reconcileIfNeeded(room);
      if (key && room.processedCommands.has(key)) return;
      throw error;
    }
    room.pausedAt = null;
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
      logError('destaques', error, room.logContext);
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
      room.pausedAt = null;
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
    const before = room.game?.id === state.id ? room.game : null;
    room.game = state;
    room.recentEvents = [...room.recentEvents, ...events].slice(-RECENT_EVENTS);
    room.lastActivityAt = Date.now();
    this.trackWaiting(room, actorId);
    this.bots.noteScene(room, events);
    if (finished) {
      room.status = 'FINISHED';
      const { winnerId } = state.result!;
      room.wins.set(winnerId, (room.wins.get(winnerId) ?? 0) + 1);
    }
    this.broadcaster.gameChanged(room, events);
    if (finished) this.broadcaster.roomChanged(room);
    this.notices.gameChanged(room, before, events);
    this.schedule(room);
  }

  /**
   * O relógio da partida e o prazo da decisão só correm enquanto quem precisa decidir está presente. O do leilão
   * corre enquanto houver alguém conectado, porque não dar lance nunca prejudica o ausente.
   */
  private withTimers(room: Room, transition: Transition): Transition {
    const { state, events, steps } = transition;
    const anyone = room.connected.length > 0;
    const acting = actingPlayerId(state);
    const clockRunning = anyone && (acting === null || room.canAct(acting));
    const isOff = (timer: Timer | undefined | null, running: boolean): boolean =>
      Boolean(timer) && (timer!.runningSince !== null) !== running;
    if (!isOff(state.clock, clockRunning) && !isOff(state.turnTimer, clockRunning) && !isOff(state.auction?.timer, anyone)) {
      return transition;
    }

    const synced = this.transition(state, { by: null, action: { type: 'SET_TIMERS', clockRunning, auctionRunning: anyone } });
    return { state: synced.state, events: [...events, ...synced.events], steps: [...steps, ...synced.steps] };
  }

  private schedule(room: Room): void {
    room.clockFailure = null;
    this.bots.schedule(room);
    this.notices.schedule(room);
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
    this.metrics.clockRetries.inc();
    const failure = String(error);
    if (failure !== room.clockFailure) logError('relógio', error, room.logContext);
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
