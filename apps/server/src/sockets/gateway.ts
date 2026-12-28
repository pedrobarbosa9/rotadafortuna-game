import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  createRoomSchema,
  gameCommandSchema,
  historySchema,
  joinRoomSchema,
  lookingSchema,
  peekRoomSchema,
  pushEndpointSchema,
  pushTargetSchema,
  reactionSchema,
  resumeRoomSchema,
  botLevelSchema,
  botPaceSchema,
  roomPasswordSchema,
  roomSettingsSchema,
  spectateSchema,
  targetPlayerSchema,
  updatePlayerSchema,
  type Ack,
  type ClientToServerEvents,
  type RemovalReason,
  type ServerToClientEvents,
  type Session,
  type SpectatorView,
  type GameAction,
} from '@rota/shared';
import { toPublicState, type Rng } from '@rota/game-engine';
import { Server, type Socket } from 'socket.io';
import type { ZodType, z } from 'zod';
import type { ServerConfig } from '../config';
import type { RoomRepository } from '../database/roomRepository';
import { TableNotices } from '../game/tableNotices';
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
import { logError, type LogContext } from '../services/log';
import type { PushSender } from '../services/push';
import type { Metrics } from '../services/metrics';

/** Identidade amarrada à conexão pelo servidor. O cliente nunca a informa em um comando. */
interface SocketIdentity {
  roomCode: string;
  playerId: string;
}
interface SocketData {
  identity?: SocketIdentity | undefined;
  /** Sala a que esta conexão só assiste. Nunca junto com uma identidade. */
  watching?: string | undefined;
}

type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type EventName = keyof ClientToServerEvents;
type RawListener = (...args: unknown[]) => void;

/** Conexão do transporte, abaixo do evento "connection" do jogo. */
interface Connection {
  request: IncomingMessage;
  /** Só o WebSocket tem `socket`. */
  readonly transport: { socket?: { terminate(): void } };
  on(event: 'packet', listener: () => void): void;
  once(event: 'close', listener: () => void): void;
  close(discard?: boolean): void;
}

/** O que falta enviar a uma conexão. A biblioteca não o declara. */
interface SendQueue {
  writeBuffer: readonly unknown[];
  close(discard: boolean): void;
}

const MAX_MESSAGE_BYTES = 16 * 1024;
/**
 * Mensagens à espera de uma conexão que não dá conta de recebê-las, cerca de 500 KB. Passou disto, ela é fechada: ao
 * voltar, a página recebe um retrato só, em vez de uma fila de estados que já não valem.
 */
const MAX_QUEUED_MESSAGES = 64;
const VIOLATIONS_BEFORE_DISCONNECT = 40;
/**
 * Tudo o que chega por uma conexão, inclusive o que o jogo ignora: eventos que não existem e avisos do próprio protocolo.
 * Folgado o bastante para quem passa do limite de eventos ouvir primeiro que precisa ter calma.
 */
const PACKET_BURST = 150;
const PACKETS_PER_SECOND = 40;
const LAST_REPLIES_MS = 1_000;
/** Jogadas que chegam aos outros com som ou cartão. */
const callsTable = (action: GameAction): boolean => action.type === 'PROPOSE_TRADE' || (action.type === 'SET_FOR_SALE' && action.isOn);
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
  metrics: Metrics,
  pushSender: PushSender | null,
  botPace = 1,
): Gateway {
  const open = new Set<Connection>();
  const openByAddress = new Map<string, number>();
  const addressOf = ({ headers, socket }: IncomingMessage): string =>
    clientAddress(headers, socket.remoteAddress, config.trustProxy);

  const io: GameServer = new Server(httpServer, {
    // A página já traz o cliente dela. Sem isto a biblioteca publicaria outro, fora da política de segurança.
    serveClient: false,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    // O estado inteiro cai para um quarto, o que em um celular são alguns megabytes a menos por partida. Sem guardar
    // contexto entre mensagens, para cada conexão não segurar memória parada. Medidas em docs/DECISIONS.md.
    perMessageDeflate: {
      threshold: 1_024,
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      zlibDeflateOptions: { level: 1 },
    },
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
    const packets = new TokenBucket(PACKET_BURST * config.rateLimitFactor, PACKETS_PER_SECOND * config.rateLimitFactor);
    connection.on('packet', () => {
      if (packets.take()) return;
      metrics.floods.inc();
      connection.close(true);
      // Fechar com educação espera a resposta do outro lado, e até lá ele continuaria mandando.
      connection.transport.socket?.terminate();
    });
    connection.once('close', () => {
      open.delete(connection);
      const left = openByAddress.get(address)! - 1;
      if (left > 0) openByAddress.set(address, left);
      else openByAddress.delete(address);
    });
  });

  function dropSlowConnections(roomId: string): void {
    for (const socketId of io.sockets.adapter.rooms.get(roomId) ?? []) {
      const connection = io.sockets.sockets.get(socketId)?.conn as unknown as SendQueue | undefined;
      if (!connection || connection.writeBuffer.length <= MAX_QUEUED_MESSAGES) continue;
      metrics.slowConnections.inc();
      connection.close(true);
    }
  }

  const broadcaster: Broadcaster = {
    roomChanged: (room) => {
      io.to(room.id).emit('room:update', toRoomView(room, config.abandonGraceMs));
      dropSlowConnections(room.id);
    },
    gameChanged: (room, events) => {
      if (!room.game) return;
      const { game, highlights } = room;
      const idleAt = games.idleAt(room);
      io.to(room.id).emit('game:update', { state: toPublicState(game), events, highlights, idleAt, serverNow: Date.now() });
      dropSlowConnections(room.id);
    },
    presence: (room, playerId, kind) => void io.to(room.id).emit('player:presence', { playerId, kind }),
    reacted: (room, playerId, reaction) => void io.to(room.id).emit('player:reaction', { playerId, reaction }),
    dismissSpectators: (room, reason) => {
      const watching = [...room.spectators];
      room.spectators.clear();
      for (const socketId of watching) dropSocket(socketId, room, null, (socket) => socket.emit('session:removed', { reason }));
    },
  };

  const clock = new ClockWatch((from, to) => {
    metrics.clockJumped(from, to);
    store.inEveryRoom((room) => rooms.skipGap(room, from, to));
  });
  const store = new RoomStore(repository, clock, config.maxLoadedRooms);
  const notices = new TableNotices(repository, pushSender, config.rateLimitFactor);
  const games = new GameService(repository, broadcaster, rng, config.idleGraceMs, clock, metrics, notices, botPace);
  const rooms = new RoomService(store, repository, games, broadcaster, config);

  metrics.watch(() => ({ ...store.liveCounts(), sockets: io.engine.clientsCount }));

  const factor = config.rateLimitFactor;
  // Criar salas é caro; tentar códigos é o caminho de quem quer adivinhar convites.
  const createLimiter = new KeyedRateLimiter(10 * factor, (1 / 30) * factor);
  const codeLimiter = new KeyedRateLimiter(30 * factor, 0.5 * factor);
  // Cifrar uma senha custa um décimo de segundo de processador.
  const newPasswordLimiter = new KeyedRateLimiter(5 * factor, (1 / 15) * factor);

  // Uma reação a cada 2 segundos por pessoa, e 20 por minuto na sala: animam a mesa, e não a tomam.
  const reactionLimiter = new KeyedRateLimiter(factor, 0.5 * factor);
  const roomReactionLimiter = new KeyedRateLimiter(20 * factor, (20 / 60) * factor);
  // Uma proposta toca no aparelho da outra pessoa, e uma placa aparece para a mesa. Sobra para negociar, e não para incomodar.
  const callLimiter = new KeyedRateLimiter(10 * factor, 0.25 * factor);

  const addressOfSocket = ({ handshake }: GameSocket): string =>
    clientAddress(handshake.headers, handshake.address, config.trustProxy);
  const throttle = (limiter: KeyedRateLimiter, socket: GameSocket): void => {
    if (!limiter.take(addressOfSocket(socket))) {
      throw new AppError('RATE_LIMITED', 'Muitas tentativas seguidas. Espere um minuto e tente de novo.');
    }
  };

  const toSpectatorView = (room: Room): SpectatorView => ({
    room: toRoomView(room, config.abandonGraceMs),
    game: games.snapshot(room),
  });
  const toSession = (room: Room, member: Member): Session => ({ ...toSpectatorView(room), playerId: member.id });

  const isIn = ({ data }: GameSocket, { code }: Room): boolean => data.identity?.roomCode === code || data.watching === code;

  /** Uma saída que chega depois de a sala acabar não tem o que desfazer. */
  const logLeaving = (code: string | undefined) => (error: unknown): void => {
    if (!(error instanceof AppError && error.code === 'ROOM_NOT_FOUND')) logError('desconexão', error, store.logContextOf(code));
  };

  /** Marca como ausente quem este socket representava, como se ele tivesse caído daquela sala. */
  async function release(socket: GameSocket, identity: SocketIdentity | undefined): Promise<void> {
    if (!identity) return;
    await store.run(identity.roomCode, async (room) => {
      // O mesmo socket pode já representar outra pessoa na mesma sala; o canal continua dele.
      if (!isIn(socket, room)) await socket.leave(room.id);
      await rooms.disconnect(room, identity.playerId, socket.id);
    });
  }

  /**
   * Amarra o socket ao participante. Deve ser o último passo da tarefa na fila da sala. Se a
   * conexão caiu enquanto a entrada era gravada, o evento de desconexão já passou e ninguém mais
   * o trataria: a pessoa é marcada como ausente aqui mesmo.
   *
   * Uma conexão ocupa um lugar só. O anterior é o que ela tem agora, e não o que tinha quando o pedido chegou: dois
   * pedidos juntos deixariam o primeiro lugar como conectado para sempre, em uma sala que nunca sairia da memória.
   */
  async function bind(socket: GameSocket, room: Room, member: Member): Promise<void> {
    if (!socket.connected) {
      await rooms.disconnect(room, member.id, socket.id);
      return;
    }
    const { identity: previous, watching } = socket.data;
    socket.data.watching = undefined;
    socket.data.identity = { roomCode: room.code, playerId: member.id };
    await socket.join(room.id);
    if (previous?.playerId !== member.id) releaseLater(socket, previous);
    stopWatchingLater(socket, watching);
  }

  /** Tira da plateia sem esperar, como `releaseLater`. */
  function stopWatchingLater(socket: GameSocket, code: string | undefined): void {
    if (code === undefined) return;
    const stop = store.run(code, async (room) => {
      if (!isIn(socket, room)) await socket.leave(room.id);
      rooms.stopSpectating(room, socket.id);
    });
    track(stop.catch(logLeaving(code)));
  }

  /**
   * A página continua aberta, mas não representa mais `playerId` (nulo para quem só assistia): `farewell` diz a ela por
   * quê. A conexão pode já ter ido para outro lugar, com a saída deste ainda na fila da sala. O novo não é tocado: sem
   * identidade, ele ficaria como conectado para sempre.
   */
  function dropSocket(socketId: string | null, room: Room, playerId: string | null, farewell: (socket: GameSocket) => void): void {
    const old = socketId ? io.sockets.sockets.get(socketId) : undefined;
    if (!old) return;
    if (playerId === null ? old.data.watching !== room.code : old.data.identity?.playerId !== playerId) return;
    old.data.identity = undefined;
    old.data.watching = undefined;
    void old.leave(room.id);
    farewell(old);
  }

  /** `remove` devolve o socket de quem perdeu o lugar com a página aberta. */
  async function removeFrom(room: Room, playerId: string, reason: RemovalReason, remove: () => Promise<string | null>): Promise<void> {
    dropSocket(await remove(), room, playerId, (removed) => removed.emit('session:removed', { reason }));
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
    track(release(socket, identity).catch(logLeaving(identity?.roomCode)));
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
        let ownName: string | undefined;
        const context = (): LogContext => {
          const { names = [], ...room } = store.logContextOf(code);
          return { ...room, event, names: ownName === undefined ? names : [...names, ownName] };
        };
        track(
          Promise.resolve()
            .then(() => {
              const payload: unknown = schema ? schema.parse(args[0]) : undefined;
              const named = payload as { code?: string; name?: string } | undefined;
              code = named?.code ?? code;
              ownName = named?.name;
              return run(payload as never);
            })
            .then((data) => respond({ ok: true, data: data ?? null }))
            .catch((error: unknown) => respond({ ok: false, error: toAckError(error, context()) })),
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

    /** Para o que é público dentro da sala: vale para quem joga e para quem só assiste. */
    async function inSight<T>(run: (room: Room) => Promise<T> | T): Promise<T> {
      const { watching } = socket.data;
      if (watching === undefined) return inRoom(run);
      return store.run(watching, (room) => {
        if (!room.spectators.has(socket.id)) throw new AppError('NOT_IN_ROOM', 'Você não está mais assistindo a esta sala.');
        return run(room);
      });
    }

    on('room:create', createRoomSchema, async (request) => {
      throttle(createLimiter, socket);
      const { code, token } = await rooms.create(request, socket.id);
      return store.run(code, async (room) => {
        const member = room.members[0]!;
        await bind(socket, room, member);
        return { ...toSession(room, member), token };
      });
    });

    on('room:peek', peekRoomSchema, async ({ code }) => {
      throttle(codeLimiter, socket);
      return store.run(code, toRoomPreview);
    });

    on('room:join', joinRoomSchema, async ({ code, name, password }) => {
      throttle(codeLimiter, socket);
      return store.run(code, async (room) => {
        const { member, token } = await rooms.join(room, { name, password, address: addressOfSocket(socket) }, socket.id);
        // Só depois de entrar: uma entrada recusada não custa o lugar que a pessoa já tinha.
        await bind(socket, room, member);
        return { ...toSession(room, member), token };
      });
    });

    on('room:resume', resumeRoomSchema, async ({ code, token }) => {
      throttle(codeLimiter, socket);
      const session = await store.run(code, async (room) => {
        const { member, replacedSocketId } = await rooms.resume(room, token, socket.id);
        dropSocket(replacedSocketId, room, member.id, (old) => old.emit('session:replaced'));
        await bind(socket, room, member);
        return toSession(room, member);
      });
      metrics.reconnects.inc();
      return session;
    });

    on('room:spectate', spectateSchema, async ({ code, password }) => {
      throttle(codeLimiter, socket);
      return store.run(code, async (room) => {
        await rooms.spectate(room, { password, address: addressOfSocket(socket) }, socket.id);
        // A conexão pode ter caído enquanto a senha era conferida, e o evento de queda já passou.
        if (!socket.connected) rooms.stopSpectating(room, socket.id);
        const { identity, watching } = socket.data;
        socket.data.identity = undefined;
        socket.data.watching = code;
        await socket.join(room.id);
        releaseLater(socket, identity);
        if (watching !== code) stopWatchingLater(socket, watching);
        return toSpectatorView(room);
      });
    });

    on('player:looking', lookingSchema, ({ isLooking }) =>
      inRoom((room, playerId) => {
        room.findMember(playerId)!.isLooking = isLooking;
      }),
    );
    register('clock:read', null, () => Promise.resolve(Date.now()));
    register('push:key', null, () => Promise.resolve(notices.publicKey));
    on('push:subscribe', pushTargetSchema, (target) => {
      throttle(codeLimiter, socket);
      return inRoom((room, playerId) => notices.subscribe(room.findMember(playerId)!, target));
    });
    on('push:unsubscribe', pushEndpointSchema, ({ endpoint }) =>
      inRoom((room, playerId) => notices.unsubscribe(room.findMember(playerId)!, endpoint)),
    );

    register('room:leave', null, async () => {
      await inRoom(async (room, playerId) => {
        await rooms.leave(room, playerId);
        // Enquanto a saída era gravada, a conexão pode ter ocupado outro lugar, que continua valendo.
        if (socket.data.identity?.playerId === playerId) socket.data.identity = undefined;
        if (!isIn(socket, room)) await socket.leave(room.id);
      });
    });

    on('room:settings', roomSettingsSchema, (settings) =>
      inRoom((room, playerId) => rooms.updateSettings(room, playerId, settings)),
    );
    on('room:bot-pace', botPaceSchema, ({ botDelayMs }) => inRoom((room, playerId) => rooms.updateBotPace(room, playerId, botDelayMs)));
    on('room:bot-level', botLevelSchema, ({ botLevel }) => inRoom((room, playerId) => rooms.updateBotLevel(room, playerId, botLevel)));
    on('room:password', roomPasswordSchema, ({ password }) => {
      if (password !== null) throttle(newPasswordLimiter, socket);
      return inRoom((room, playerId) => rooms.updatePassword(room, playerId, password));
    });
    on('player:update', updatePlayerSchema, (changes) =>
      inRoom((room, playerId) => rooms.updatePlayer(room, playerId, changes)),
    );
    on('player:remove-absent', targetPlayerSchema, ({ playerId: targetId }) =>
      inRoom((room, playerId) => removeFrom(room, targetId, 'IDLE', () => rooms.removeAbsent(room, playerId, targetId))),
    );
    on('player:kick', targetPlayerSchema, ({ playerId: targetId }) =>
      inRoom((room, playerId) => removeFrom(room, targetId, 'KICKED', () => rooms.kick(room, playerId, targetId))),
    );
    register('room:add-bot', null, () => inRoom((room, playerId) => rooms.addBot(room, playerId)));
    on('player:bot-takeover', targetPlayerSchema, ({ playerId: targetId }) => inRoom((room) => rooms.letBotPlay(room, targetId)));
    register('room:rematch', null, () => inRoom((room, playerId) => rooms.rematch(room, playerId)));
    register('game:start', null, () => inRoom((room, playerId) => rooms.start(room, playerId)));
    on('game:action', gameCommandSchema, (command) =>
      inRoom((room, playerId) => {
        if (callsTable(command.action) && !callLimiter.take(playerId)) {
          throw new AppError('RATE_LIMITED', 'Você já chamou a mesa várias vezes seguidas. Espere alguns segundos e tente de novo.');
        }
        return games.act(room, playerId, command);
      }),
    );
    register('game:end-bots', null, () => inRoom((room) => games.endForBots(room)));
    register('game:sync', null, () =>
      inRoom((room, playerId) => toSession(room, room.findMember(playerId)!)),
    );
    // Quem assiste vê o mesmo histórico: os eventos são públicos.
    on('game:history', historySchema, ({ beforeSeq }) => inSight((room) => games.history(room, beforeSeq)));
    register('game:replay', null, () => {
      // Lê a partida inteira do banco: ninguém precisa disso muitas vezes por minuto.
      throttle(codeLimiter, socket);
      return inSight((room) => games.replay(room));
    });
    on('room:react', reactionSchema, ({ reaction }) =>
      inRoom((room, playerId) => {
        if (!reactionLimiter.take(playerId) || !roomReactionLimiter.take(room.id)) {
          throw new AppError('RATE_LIMITED', 'Espere um instante para reagir de novo.');
        }
        broadcaster.reacted(room, playerId, reaction);
      }),
    );

    socket.on('disconnect', () => {
      const { identity, watching } = socket.data;
      socket.data.identity = undefined;
      socket.data.watching = undefined;
      releaseLater(socket, identity);
      stopWatchingLater(socket, watching);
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
      newPasswordLimiter.sweep();
      reactionLimiter.sweep();
      callLimiter.sweep();
      notices.sweep();
      roomReactionLimiter.sweep();
      rooms.sweep();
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
      await notices.close();
      await store.close();
    },
  };
}
