import { actingPlayerId, contenders, deadlineOf } from '@rota/game-engine';
import { MAX_PUSH_TARGETS, type GameEvent, type GameState, type NoticeKind, type PlayerId, type PushTarget } from '@rota/shared';
import type { RoomRepository } from '../database/roomRepository';
import { KeyedRateLimiter } from '../middleware/rateLimit';
import type { Member, Room } from '../rooms/room';
import { AppError } from '../services/errors';
import { logError } from '../services/log';
import type { PushSender } from '../services/push';

const SOON_MS = 30_000;
/** Um prazo que já nasce curto dispensa o segundo aviso: "é sua vez" acabou de sair. */
const LEAST_BEFORE_SOON_MS = 10_000;

/** Quem precisa saber do que acabou de acontecer, e do quê. Um aviso por pessoa: o que mais importa. */
export function noticesFor(before: GameState | null, state: GameState, events: readonly GameEvent[]): Map<PlayerId, NoticeKind> {
  const notices = new Map<PlayerId, NoticeKind>();
  if (state.phase === 'GAME_OVER') {
    if (before?.phase !== 'GAME_OVER') for (const id of state.order) notices.set(id, 'OVER');
    return notices;
  }
  for (const event of events) if (event.type === 'TRADE_PROPOSED') notices.set(event.trade.toId, 'TRADE');
  const acting = actingPlayerId(state);
  if (acting !== null && acting !== (before && actingPlayerId(before))) notices.set(acting, 'TURN');
  if (state.auction && !before?.auction) for (const id of contenders(state)) notices.set(id, 'AUCTION');
  return notices;
}

/**
 * Avisa fora da tela quem a mesa espera. Só depois de publicada a jogada, sem fazer ninguém esperar, e uma falha aqui
 * nunca chega ao jogo. O aviso diz apenas o que houve: nem sala, nem apelido, nem valor.
 */
export class TableNotices {
  private readonly pending = new Set<Promise<void>>();
  /** Propostas em sequência não viram uma chuva de avisos. */
  private readonly limiter: KeyedRateLimiter;

  constructor(
    private readonly repository: RoomRepository,
    private readonly sender: PushSender | null,
    limitFactor: number,
  ) {
    this.limiter = new KeyedRateLimiter(6 * limitFactor, (1 / 10) * limitFactor);
  }

  /** O que o navegador precisa para se inscrever. Nulo quando este servidor não envia avisos. */
  get publicKey(): string | null {
    return this.sender?.publicKey ?? null;
  }

  async subscribe(member: Member, target: PushTarget): Promise<void> {
    if (!this.sender) throw new AppError('NOT_ALLOWED', 'Este servidor não envia avisos.');
    const others = member.pushTargets.filter(({ endpoint }) => endpoint !== target.endpoint);
    const kept = [...others, target].slice(-MAX_PUSH_TARGETS);
    await this.repository.savePushTargets(member.id, kept);
    member.pushTargets = kept;
  }

  async unsubscribe(member: Member, endpoint: string): Promise<void> {
    const kept = member.pushTargets.filter((target) => target.endpoint !== endpoint);
    if (kept.length === member.pushTargets.length) return;
    await this.repository.savePushTargets(member.id, kept);
    member.pushTargets = kept;
  }

  gameChanged(room: Room, before: GameState | null, events: readonly GameEvent[]): void {
    if (!this.sender || !room.game) return;
    for (const [playerId, kind] of noticesFor(before, room.game, events)) this.tell(room, playerId, kind);
  }

  /** Prepara o "faltam 30 segundos" do prazo que está correndo. Chamado sempre que os relógios mudam. */
  schedule(room: Room): void {
    if (room.soonTimer) clearTimeout(room.soonTimer);
    room.soonTimer = null;
    const { game } = room;
    if (!this.sender || !game?.turnTimer || room.isDiscarded) return;
    const deadline = deadlineOf(game.turnTimer);
    const acting = actingPlayerId(game);
    if (deadline === null || acting === null) return;
    const delay = deadline - SOON_MS - Date.now();
    if (delay < LEAST_BEFORE_SOON_MS) return;
    room.soonTimer = setTimeout(() => this.tell(room, acting, 'SOON'), delay);
  }

  sweep(): void {
    this.limiter.sweep();
  }

  /** Espera os envios em curso, que têm prazo curto. */
  async close(): Promise<void> {
    await Promise.allSettled(this.pending);
  }

  private tell(room: Room, playerId: PlayerId, kind: NoticeKind): void {
    const member = room.findMember(playerId);
    if (!member || member.isBot || member.hasLeft || member.pushTargets.length === 0) return;
    if (member.socketId !== null && member.isLooking) return;
    if (member.playedByBot && kind !== 'OVER') return;
    if (!this.limiter.take(playerId)) return;
    for (const target of member.pushTargets) {
      const sending = this.deliver(member, target, kind).catch((error: unknown) => logError('aviso', error, room.logContext));
      this.pending.add(sending);
      void sending.finally(() => this.pending.delete(sending));
    }
  }

  private async deliver(member: Member, target: PushTarget, kind: NoticeKind): Promise<void> {
    if ((await this.sender!.send(target, kind)) === 'GONE') await this.unsubscribe(member, target.endpoint);
  }
}
