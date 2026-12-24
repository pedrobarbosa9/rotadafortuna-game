import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  createRoomSchema,
  gameCommandSchema,
  historySchema,
  joinRoomSchema,
  peekRoomSchema,
  resumeRoomSchema,
  roomSettingsSchema,
  targetPlayerSchema,
  updatePlayerSchema,
  type Ack,
  type ClientToServerEvents,
  type RemovalReason,
  type ServerToClientEvents,
  type Session,
} from '@rota/shared';
import { toPublicState, type Rng } from '@rota/game-engine';
import { Server, type Socket } from 'socket.io';
import type { ZodType, z } from 'zod';
import type { ServerConfig } from '../config';
import type { RoomRepository } from '../database/roomRepository';
import { GameService } from '../game/gameService';
import { clientAddress } from '../middleware/address';
import { isOriginAllowed } from '../middleware/origin';
import { KeyedRateLimiter, TokenBucket } from '../middleware/rateLimit';
import type { Broadcaster } from '../rooms/broadcaster';
import { toRoomPreview, toRoomView, type Member, type Room } from '../rooms/room';
import { RoomService } from '../rooms/roomService';
import { RoomStore } from '../rooms/roomStore';
import { ClockWatch } from '../services/clockWatch';
import { AppError, toAckError } from '../services/errors';
import { logError } from '../services/log';

/** Identidade amarrada à conexão pelo servidor. O cliente nunca a informa em um comando. */
interface SocketIdentity {
  roomCode: string;
  playerId: string;
}
interface SocketData {
  identity?: SocketIdentity;
}

type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type EventName = keyof ClientToServerEvents;
type RawListener = (...args: unknown[]) => void;

/** Conexão do transporte, abaixo do evento "connection" do jogo. */
interface Connection {
  request: IncomingMessage;
  once(event: 'close', listener: () => void): void;
  close(): void;
}

const MAX_MESSAGE_BYTES = 16 * 1024;
const VIOLATIONS_BEFORE_DISCONNECT = 40;
const LAST_REPLIES_MS = 1_000;
const WRONG_ORIGIN = 'Esta página não tem permissão para usar o servidor. Abra o jogo pelo endereço do convite.';
const TOO_MANY_CONNECTIONS =
  'Há conexões demais abertas neste endereço de rede. Feche as abas do jogo que não estiver usando.';

export interface Gateway {
  io: GameServer;
  store: RoomStore;
  sweep(): void;
  /**
   * Desliga sem perder jogada: responde o que já chegou, ignora o que chegar depois, fecha as
   * conexões e espera a última gravação de cada sala.
   */
  close(): Promise<void>;
}

export function createGateway(
  httpServer: HttpServer,
  repository: RoomRepository,
  config: ServerConfig,
  rng: Rng,
): Gateway {
  const open = new Set<Connection>();
  const openByAddress = new Map<string, number>();
  const addressOf = ({ headers, socket }: IncomingMessage): string =>
    clientAddress(headers, socket.remoteAddress, config.trustProxy);

  const io: GameServer = new Server(httpServer, {
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    // Detecta queda de conexão em cerca de 20 segundos no pior caso.
    pingInterval: 10_000,
    pingTimeout: 10_000,
    cors: { origin: config.allowedOrigins },
    allowRequest: (request, done) => {
      if (!isOriginAllowed(request, config.allowedOrigins)) done(WRONG_ORIGIN, false);
      else if ((openByAddress.get(addressOf(request)) ?? 0) >= config.maxConnectionsPerIp) done(TOO_MANY_CONNECTIONS, false);
      else done(null, true);
    },
  });
  // Conta no transporte, e não no evento "connection" do jogo: uma conexão aberta que nunca se apresenta
  // também ocupa o servidor.
  io.engine.on('connection', (connection: Connection) => {
    const address = addressOf(connection.request);
    open.add(connection);
    openByAddress.set(address, (openByAddress.get(address) ?? 0) + 1);
    connection.once('close', () => {
      open.delete(connection);
      const left = openByAddress.get(address)! - 1;
      if (left > 0) openByAddress.set(address, left);
      else openByAddress.delete(address);
    });
  });

  const broadcaster: Broadcaster = {
    roomChanged: (room) => void io.to(room.id).emit('room:update', toRoomView(room, config.abandonGraceMs)),
    gameChanged: (room, events) => {
      if (!room.game) return;
      const { game, highlights } = room;
      const idleAt = games.idleAt(room);
      io.to(room.id).emit('game:update', { state: toPublicState(game), events, highlights, idleAt, serverNow: Date.now() });
    },
    presence: (room, playerId, kind) => void io.to(room.id).emit('player:presence', { playerId, kind }),
  };

  const clock = new ClockWatch((from, to) => store.inEveryRoom((room) => rooms.skipGap(room, from, to)));
  const store = new RoomStore(repository, clock);
  const games = new GameService(repository, broadcaster, rng, config.idleGraceMs, clock);
  const rooms = new RoomService(store, repository, games, broadcaster, config);

  const factor = config.rateLimitFactor;
  // Criar salas é caro; tentar códigos é o caminho de quem quer adivinhar convites.
  const createLimiter = new KeyedRateLimiter(10 * factor, (1 / 30) * factor);
  const codeLimiter = new KeyedRateLimiter(30 * factor, 0.5 * factor);

  const throttle = (limiter: KeyedRateLimiter, socket: GameSocket): void => {
    const { headers, address } = socket.handshake;
    if (!limiter.take(clientAddress(headers, address, config.trustProxy))) {
      throw new AppError('RATE_LIMITED', 'Muitas tentativas seguidas. Espere um minuto e tente de novo.');
    }
  };

  const toSession = (room: Room, member: Member): Session => ({
    room: toRoomView(room, config.abandonGraceMs),
    playerId: member.id,
    game: games.snapshot(room),
  });

  /** Marca como ausente quem este socket representava, como se ele tivesse caído daquela sala. */
  async function release(socket: GameSocket, identity: SocketIdentity | undefined): Promise<void> {
    if (!identity) return;
    await store.run(identity.roomCode, async (room) => {
      // O mesmo socket pode já representar outra pessoa na mesma sala; o canal continua dele.
      if (socket.data.identity?.roomCode !== room.code) await socket.leave(room.id);
      await rooms.disconnect(room, identity.playerId, socket.id);
    });
  }

  /**
   * Amarra o socket ao participante. Deve ser o último passo da tarefa na fila da sala. Se a
   * conexão caiu enquanto a entrada era gravada, o evento de desconexão já passou e ninguém mais
   * o trataria: a pessoa é marcada como ausente aqui mesmo.
   */
  async function bind(socket: GameSocket, room: Room, member: Member): Promise<void> {
    if (!socket.connected) {
      await rooms.disconnect(room, member.id, socket.id);
      return;
    }
    socket.data.identity = { roomCode: room.code, playerId: member.id };
    await socket.join(room.id);
  }

  /** A página continua aberta, mas não representa mais ninguém: `farewell` diz a ela por quê. */
  function dropSocket(socketId: string | null, room: Room, farewell: (socket: GameSocket) => void): void {
    const old = socketId ? io.sockets.sockets.get(socketId) : undefined;
    if (!old) return;
    old.data.identity = undefined;
    void old.leave(room.id);
    farewell(old);
  }

  /** `remove` devolve o socket de quem perdeu o lugar com a página aberta. */
  async function removeFrom(room: Room, reason: RemovalReason, remove: () => Promise<string | null>): Promise<void> {
    dropSocket(await remove(), room, (removed) => removed.emit('session:removed', { reason }));
  }

  /** Mensagens em atendimento e saídas de sala ainda sem gravar. O desligamento espera por elas. */
  const pending = new Set<Promise<unknown>>();
  let isClosing = false;

  function track(task: Promise<unknown>): void {
    pending.add(task);
    void task.finally(() => pending.delete(task));
  }

  async function drain(): Promise<void> {
    while (pending.size > 0) await Promise.all(pending);
  }

  /**
   * Solta sem esperar. Quem troca de sala recebe a resposta já: se ela aguardasse a fila da sala
   * antiga, avisos mais novos da sala nova chegariam antes dela.
   */
  function releaseLater(socket: GameSocket, identity: SocketIdentity | undefined): void {
    track(release(socket, identity).catch((error: unknown) => logError('desconexão', error, { room: store.idOf(identity?.roomCode) })));
  }

  io.on('connection', (socket) => {
    const bucket = new TokenBucket(40 * factor, 12 * factor);
    let violations = 0;

    /** Toda mensagem passa por aqui: frequência, formato, execução e resposta padronizada. */
    function register(event: EventName, schema: ZodType | null, run: (payload: never) => Promise<unknown>): void {
      const listener: RawListener = (...args) => {
        // Sem resposta, o navegador reenvia o mesmo comando ao reconectar, e ele vale uma vez só.
        if (isClosing) return;
        const reply = args.at(-1);
        // Antes de olhar o conteúdo: mensagens malformadas também gastam a cota.
        const allowed = bucket.take();
        if (!allowed) {
          violations += 1;
          if (violations > VIOLATIONS_BEFORE_DISCONNECT) socket.disconnect(true);
        }
        if (typeof reply !== 'function') return;
        const respond = reply as (ack: Ack<unknown>) => void;
        if (!allowed) {
          respond({ ok: false, error: { code: 'RATE_LIMITED', message: 'Calma! Espere um instante antes de agir de novo.' } });
          return;
        }
        // Quem está entrando ainda não tem sala própria: vale a do pedido, depois de validada.
        let code = socket.data.identity?.roomCode;
        track(
          Promise.resolve()
            .then(() => {
              const payload: unknown = schema ? schema.parse(args[0]) : undefined;
              code = (payload as { code?: string } | undefined)?.code ?? code;
              return run(payload as never);
            })
            .then((data) => respond({ ok: true, data: data ?? null }))
            .catch((error: unknown) => respond({ ok: false, error: toAckError(error, { room: store.idOf(code), event }) })),
        );
      };
      (socket as unknown as { on(name: string, fn: RawListener): void }).on(event, listener);
    }

    function on<S extends ZodType>(
      event: EventName,
      schema: S,
      run: (payload: z.output<S>) => Promise<unknown>,
    ): void {
      register(event, schema, run as (payload: never) => Promise<unknown>);
    }

    /** Executa na fila da sala, com a identidade que o servidor amarrou a este socket. */
    async function inRoom<T>(run: (room: Room, playerId: string) => Promise<T> | T): Promise<T> {
      const { identity } = socket.data;
      if (!identity) throw new AppError('NOT_IN_ROOM', 'Você não está em uma sala.');
      return store.run(identity.roomCode, (room) => {
        const member = room.findMember(identity.playerId);
        if (!member || member.socketId !== socket.id) {
          throw new AppError('NOT_IN_ROOM', 'Sua conexão com essa sala não está mais ativa.');
        }
        return run(room, identity.playerId);
      });
    }

    on('room:create', createRoomSchema, async ({ name }) => {
      throttle(createLimiter, socket);
      const previous = socket.data.identity;
      const { code, token } = await rooms.create(name, socket.id);
      const session = await store.run(code, async (room) => {
        const member = room.members[0]!;
        await bind(socket, room, member);
        return { ...toSession(room, member), token };
      });
      releaseLater(socket, previous);
      return session;
    });

    on('room:peek', peekRoomSchema, async ({ code }) => {
      throttle(codeLimiter, socket);
      return store.run(code, toRoomPreview);
    });

    on('room:join', joinRoomSchema, async ({ code, name }) => {
      throttle(codeLimiter, socket);
      const previous = socket.data.identity;
      const session = await store.run(code, async (room) => {
        const { member, token } = await rooms.join(room, name, socket.id);
        await bind(socket, room, member);
        return { ...toSession(room, member), token };
      });
      // Só depois de entrar: uma entrada recusada não custa o lugar que a pessoa já tinha.
      releaseLater(socket, previous);
      return session;
    });

    on('room:resume', resumeRoomSchema, async ({ code, token }) => {
      throttle(codeLimiter, socket);
      const previous = socket.data.identity;
      const session = await store.run(code, async (room) => {
        const { member, replacedSocketId } = await rooms.resume(room, token, socket.id);
        dropSocket(replacedSocketId, room, (old) => old.emit('session:replaced'));
        await bind(socket, room, member);
        return toSession(room, member);
      });
      if (previous?.playerId !== session.playerId) releaseLater(socket, previous);
      return session;
    });

    register('room:leave', null, async () => {
      await inRoom(async (room, playerId) => {
        await rooms.leave(room, playerId);
        socket.data.identity = undefined;
        await socket.leave(room.id);
      });
    });

    on('room:settings', roomSettingsSchema, (settings) =>
      inRoom((room, playerId) => rooms.updateSettings(room, playerId, settings)),
    );
    on('player:update', updatePlayerSchema, (changes) =>
      inRoom((room, playerId) => rooms.updatePlayer(room, playerId, changes)),
    );
    on('player:remove-absent', targetPlayerSchema, ({ playerId: targetId }) =>
      inRoom((room, playerId) => removeFrom(room, 'IDLE', () => rooms.removeAbsent(room, playerId, targetId))),
    );
    on('player:kick', targetPlayerSchema, ({ playerId: targetId }) =>
      inRoom((room, playerId) => removeFrom(room, 'KICKED', () => rooms.kick(room, playerId, targetId))),
    );
    register('room:rematch', null, () => inRoom((room, playerId) => rooms.rematch(room, playerId)));
    register('game:start', null, () => inRoom((room, playerId) => rooms.start(room, playerId)));
    on('game:action', gameCommandSchema, (command) =>
      inRoom((room, playerId) => games.act(room, playerId, command)),
    );
    register('game:sync', null, () =>
      inRoom((room, playerId) => toSession(room, room.findMember(playerId)!)),
    );
    on('game:history', historySchema, ({ beforeSeq }) => inRoom((room) => games.history(room, beforeSeq)));

    socket.on('disconnect', () => {
      const { identity } = socket.data;
      socket.data.identity = undefined;
      releaseLater(socket, identity);
    });
  });

  /**
   * Fecha cada conexão depois de enviar o que falta. O `io.close()` sozinho descartaria as últimas
   * respostas. Quem não receber a tempo (rede parada) é dado como fora por ele em seguida.
   */
  async function closeConnections(): Promise<void> {
    const closed = [...open].map(
      (connection) =>
        new Promise<void>((done) => {
          connection.once('close', done);
          connection.close();
        }),
    );
    await Promise.race([Promise.all(closed), sleep(LAST_REPLIES_MS, undefined, { ref: false })]);
  }

  return {
    io,
    store,
    sweep() {
      createLimiter.sweep();
      codeLimiter.sweep();
    },
    async close() {
      isClosing = true;
      clock.stop();
      await drain();
      await closeConnections();
      // Ele só termina quando a última conexão cai, e a de um celular com a tela bloqueada não responde ao pedido de
      // fechar. Depois do prazo o desligamento segue, e quem corta o que sobrou é o `shutDown`, em app.ts.
      await Promise.race([io.close(), sleep(LAST_REPLIES_MS, undefined, { ref: false })]);
      // Cada conexão que fechou ainda marca a pessoa como ausente e pausa o relógio da partida.
      await drain();
      await store.close();
    },
  };
}
