import { HIGHLIGHT_EVENT_TYPES, pauseAllTimers, selectHighlights } from '@rota/game-engine';
import {
  REPLAY_FORMAT,
  REPLAY_VERSION,
  replayStartSchema,
  type GameEvent,
  type GameState,
  type Pawn,
  type PushTarget,
  type PlayerColor,
  type PlayerId,
  type Replay,
  type ReplayStart,
  type ReplayStep,
  type RoomStatus,
} from '@rota/shared';
import { readStoredEvent, toStoredEvent } from '@rota/shared/events';
import { RECENT_EVENTS, Room, type Member } from '../rooms/room';
import { AppError } from '../services/errors';
import { logError } from '../services/log';
import { emptyWriteAheadLog, type Database } from './client';
import { UnreadableGameError, hydrateGameState, hydrateSettings } from './gameState';

interface EventRow {
  seq: number;
  at: Date;
  payload: string;
}

const toEventRow = (gameId: string, { seq, at, ...body }: GameEvent) => ({
  gameId,
  seq,
  type: body.type,
  payload: toStoredEvent(body),
  at: new Date(at),
});

/**
 * Os eventos que esta versão do jogo entende. Um que ela não entende fica no banco, vai para o log e some do histórico:
 * o estado da partida não depende dele, e uma linha a menos não pode custar a partida nem a tela de vitória.
 */
function readEvents(gameId: string, rows: readonly EventRow[]): GameEvent[] {
  const events: GameEvent[] = [];
  const problems: string[] = [];
  for (const { seq, at, payload } of rows) {
    const { event, problem } = readStoredEvent(payload);
    if (event) events.push({ ...event, seq, at: at.getTime() });
    else problems.push(`${seq} (${problem})`);
  }
  if (problems.length > 0) {
    const more = problems.length > 5 ? ` e mais ${problems.length - 5}` : '';
    logError('eventos ignorados', `${problems.slice(0, 5).join('; ')}${more}`, { game: gameId });
  }
  return events;
}

const toGameColumns = (state: GameState) => ({
  version: state.version,
  phase: state.phase,
  turn: state.turn,
  currentPlayerId: state.currentPlayerId,
  state: JSON.stringify(state),
  winnerId: state.result?.winnerId ?? null,
  finishedAt: state.endedAt === null ? null : new Date(state.endedAt),
});

const untouchedSince = (cutoff: Date) => ({ updatedAt: { lt: cutoff }, games: { none: { updatedAt: { gte: cutoff } } } });

/** Um passo e a versão a que ele levou a partida. */
export interface VersionedStep {
  version: number;
  step: ReplayStep;
}

/** Identidade de um comando: o mesmo `requestId` de outro jogador é outro comando. */
export const commandKey = (playerId: PlayerId, requestId: string): string => `${playerId}:${requestId}`;

/**
 * Toda escrita usa `$transaction`, mesmo a de um comando só. As salas dividem uma conexão, e o
 * adaptador do SQLite só isola transações entre si: um comando avulso entraria na transação que
 * outra sala tivesse aberta e seria desfeito junto com ela. Para um comando só, use a forma com
 * função: o Prisma executa uma lista de um item sem abrir transação.
 */
export class RoomRepository {
  /** Algo foi apagado e ainda pode ser lido no `-wal`. Começa ligado: o servidor pode ter caído antes de esvaziá-lo. */
  private hasTraces = true;

  constructor(private readonly db: Database) {}

  /**
   * Falha se o banco não puder gravar. Pede a vez de escrever e não altera nada: só ler daria certo com
   * outro programa travando o arquivo, e o jogo estaria parado.
   */
  async ping(): Promise<void> {
    await this.db.$transaction((tx) => tx.room.deleteMany({ where: { id: '' } }));
  }

  async isCodeTaken(code: string): Promise<boolean> {
    return (await this.db.room.count({ where: { code } })) > 0;
  }

  /** Grava sala e participantes como um conjunto só. */
  async saveRoom(room: Room): Promise<void> {
    const columns = {
      status: room.status,
      hostId: room.hostId,
      settings: JSON.stringify(room.settings),
      passwordHash: room.passwordHash,
      currentGameId: room.game?.id ?? null,
    };
    await this.db.$transaction([
      this.db.room.upsert({
        where: { id: room.id },
        create: { id: room.id, code: room.code, createdAt: new Date(room.openedAt), ...columns },
        update: columns,
      }),
      this.db.roomPlayer.deleteMany({
        where: { roomId: room.id, id: { notIn: room.members.map((member) => member.id) } },
      }),
      ...room.members.map(({ id, name, color, pawn, seat, ready, hasLeft, tokenHash, isBot, playedByBot }) => {
        const data = { name, color, pawn, seat, ready, hasLeft, tokenHash, isBot, playedByBot };
        return this.db.roomPlayer.upsert({
          where: { id },
          create: { id, roomId: room.id, ...data },
          update: data,
        });
      }),
      // Quem saiu não recebe mais nada desta sala.
      this.db.pushTarget.deleteMany({
        where: { playerId: { in: room.members.filter(({ hasLeft }) => hasLeft).map(({ id }) => id) } },
      }),
    ]);
  }

  /** Troca a lista inteira de navegadores que uma pessoa inscreveu. */
  async savePushTargets(playerId: PlayerId, targets: PushTarget[]): Promise<void> {
    await this.db.$transaction([
      this.db.pushTarget.deleteMany({ where: { playerId } }),
      this.db.pushTarget.createMany({ data: targets.map((target) => ({ playerId, ...target })) }),
    ]);
  }

  async deleteRoom(roomId: string): Promise<void> {
    await this.db.$transaction((tx) => tx.room.deleteMany({ where: { id: roomId } }));
    this.hasTraces = true;
  }

  async createGame(roomId: string, state: GameState, events: GameEvent[], start: ReplayStart): Promise<void> {
    await this.db.$transaction([
      this.db.game.create({
        data: { id: state.id, roomId, ...toGameColumns(state), startedAt: new Date(state.startedAt) },
      }),
      this.db.room.update({ where: { id: roomId }, data: { status: 'PLAYING', currentGameId: state.id } }),
      this.db.gameEvent.createMany({ data: events.map((event) => toEventRow(state.id, event)) }),
      this.db.gameStep.create({ data: { gameId: state.id, version: state.version, payload: JSON.stringify(start) } }),
    ]);
  }

  /**
   * Grava uma transição inteira ou nada: estado, eventos, o comando que a originou e como repeti-la. A condição
   * na versão anterior garante que duas gravações nunca partam do mesmo estado.
   */
  async saveTransition(
    roomId: string,
    previousVersion: number,
    state: GameState,
    events: GameEvent[],
    command: { playerId: PlayerId; requestId: string } | null,
    steps: VersionedStep[],
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.game.updateMany({
        where: { id: state.id, version: previousVersion },
        data: toGameColumns(state),
      });
      if (count !== 1) throw new Error(`Versão ${previousVersion} da partida ${state.id} já foi substituída.`);
      if (events.length > 0) {
        await tx.gameEvent.createMany({ data: events.map((event) => toEventRow(state.id, event)) });
      }
      await tx.gameStep.createMany({
        data: steps.map(({ version, step }) => ({ gameId: state.id, version, payload: JSON.stringify(step) })),
      });
      if (command) await tx.processedCommand.create({ data: { gameId: state.id, ...command } });
      if (state.phase === 'GAME_OVER') {
        await tx.room.update({ where: { id: roomId }, data: { status: 'FINISHED' } });
      }
    });
  }

  async eventsBefore(gameId: string, beforeSeq: number, limit: number): Promise<GameEvent[]> {
    const rows = await this.db.gameEvent.findMany({
      where: { gameId, seq: { lt: beforeSeq } },
      orderBy: { seq: 'desc' },
      take: limit,
    });
    return readEvents(gameId, rows.reverse());
  }

  /**
   * Como refazer a partida, do começo ao fim. Null se falta algum passo: ela começou em uma versão do jogo que ainda não
   * os guardava, ou com regras que hoje não se leem mais.
   */
  async readReplay(gameId: string): Promise<Replay | null> {
    const game = await this.db.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { version: true, winnerId: true, steps: { orderBy: { version: 'asc' } } },
    });
    const [first, ...rest] = game.steps;
    const isComplete = game.steps.length === game.version && game.steps.every(({ version }, i) => version === i + 1);
    if (!first || !isComplete || game.winnerId === null) return null;
    // Pelo esquema, e não direto do JSON: ele completa o que ainda não existia quando a partida foi gravada.
    const start = replayStartSchema.safeParse(JSON.parse(first.payload));
    if (!start.success) return null;
    return {
      format: REPLAY_FORMAT,
      version: REPLAY_VERSION,
      id: gameId,
      start: start.data,
      steps: rest.map(({ payload }) => JSON.parse(payload) as ReplayStep),
      end: { version: game.version, winnerId: game.winnerId },
    };
  }

  /** O que marcou a partida, escolhido entre todos os eventos gravados. */
  async highlights(gameId: string): Promise<GameEvent[]> {
    const rows = await this.db.gameEvent.findMany({
      where: { gameId, type: { in: [...HIGHLIGHT_EVENT_TYPES] } },
      orderBy: { seq: 'asc' },
    });
    return selectHighlights(readEvents(gameId, rows));
  }

  /** Reconstrói a sala do banco, com todos desconectados e os relógios parados. */
  async loadRoom(code: string): Promise<Room | null> {
    const row = await this.db.room.findUnique({ where: { code }, include: { players: { include: { pushTargets: true } } } });
    if (!row) return null;

    const now = Date.now();
    const room = new Room(row.id, row.code, row.hostId, hydrateSettings(row.settings));
    room.openedAt = row.createdAt.getTime();
    room.status = row.status as RoomStatus;
    room.passwordHash = row.passwordHash;
    room.members = row.players
      .map((player): Member => ({
        id: player.id,
        name: player.name,
        color: player.color as PlayerColor,
        pawn: player.pawn as Pawn,
        seat: player.seat,
        ready: player.ready,
        tokenHash: player.tokenHash,
        hasLeft: player.hasLeft,
        isBot: player.isBot,
        playedByBot: player.playedByBot,
        socketId: null,
        disconnectedAt: player.isBot ? null : now,
        waitedMs: 0,
        isLooking: false,
        pushTargets: player.pushTargets.map(({ endpoint, p256dh, auth }) => ({ endpoint, p256dh, auth })),
      }))
      .sort((a, b) => a.seat - b.seat);

    room.wins = await this.winsIn(row.id);
    if (row.currentGameId) await this.loadGameInto(room, row.currentGameId);
    return room;
  }

  private async winsIn(roomId: string): Promise<Map<PlayerId, number>> {
    const rows = await this.db.game.groupBy({ by: ['winnerId'], where: { roomId, winnerId: { not: null } }, _count: true });
    return new Map(rows.map(({ winnerId, _count }) => [winnerId!, _count]));
  }

  /** Partida exatamente como está gravada, com os comandos já executados. */
  async readGame(gameId: string): Promise<{ state: GameState; savedAt: number; commands: Set<string> }> {
    const game = await this.db.game.findUniqueOrThrow({ where: { id: gameId }, include: { commands: true } });
    return {
      state: hydrateGameState(game.state),
      savedAt: game.updatedAt.getTime(),
      commands: new Set(game.commands.map(({ playerId, requestId }) => commandKey(playerId, requestId))),
    };
  }

  private async loadGameInto(room: Room, gameId: string): Promise<void> {
    const { state, savedAt, commands } = await this.readGame(gameId).catch((error: unknown) => {
      if (!(error instanceof UnreadableGameError)) throw error;
      logError('partida ilegível', error, { room: room.id, game: gameId });
      throw new AppError(
        'GAME_UNREADABLE',
        'Esta partida foi salva em um formato que o servidor não consegue abrir. Ela continua guardada. Para jogar agora, crie outra sala.',
      );
    });
    // O tempo em que o servidor ficou fora do ar não é descontado de ninguém.
    room.game = pauseAllTimers(state, savedAt);
    room.pausedAt = savedAt;
    room.recentEvents = await this.eventsBefore(gameId, state.eventSeq + 1, RECENT_EVENTS);
    room.processedCommands = commands;
    if (state.phase === 'GAME_OVER') room.highlights = await this.highlights(gameId);
  }

  /** Códigos das salas em que nenhuma partida começou, sem mudança desde então. */
  async lobbiesUntouchedSince(cutoff: Date): Promise<string[]> {
    const rows = await this.db.room.findMany({
      where: { status: 'LOBBY', updatedAt: { lt: cutoff }, games: { none: {} } },
      select: { code: true },
    });
    return rows.map(({ code }) => code);
  }

  /** Quais destas salas não têm nenhuma mudança desde então, nem nas partidas delas. */
  async untouchedAmong(ids: string[], cutoff: Date): Promise<Set<string>> {
    const rows = await this.db.room.findMany({ where: { id: { in: ids }, ...untouchedSince(cutoff) }, select: { id: true } });
    return new Set(rows.map(({ id }) => id));
  }

  /** De uma vez só, sem abrir nenhuma: assim uma partida que esta versão não consegue ler também vence. */
  async deleteStaleRooms(cutoff: Date, keptIds: string[]): Promise<number> {
    const { count } = await this.db.$transaction((tx) =>
      tx.room.deleteMany({ where: { id: { notIn: keptIds }, ...untouchedSince(cutoff) } }),
    );
    if (count > 0) this.hasTraces = true;
    return count;
  }

  /** Completa o que foi apagado. Se não der agora, a próxima limpeza tenta de novo. */
  async eraseTraces(): Promise<void> {
    if (!this.hasTraces) return;
    // Antes de esperar: uma sala apagada nesse meio tempo volta a marcar, e isso não pode se perder.
    this.hasTraces = false;
    if (!(await emptyWriteAheadLog(this.db))) this.hasTraces = true;
  }
}
