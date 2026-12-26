import { RuleError, nextBotMove, plainBotMove, styleOfBot, toPublicState, type BotMove, type BotTable, type Rng } from '@rota/game-engine';
import { FAST_BOT_DELAY_MS, FAST_MOTION, type GameEvent } from '@rota/shared';
import type { Room } from '../rooms/room';
import { logError } from '../services/log';
import { steadyNow } from '../services/steadyClock';

/**
 * Quanto a tela leva para mostrar cada coisa, como em `TIMING` de apps/web/src/services/presenter.ts. O bot espera a
 * cena acabar: jogando no ritmo do servidor, ele faria a fila de animações pular o que as pessoas precisam ver.
 */
const SCENE_MS = { dice: 1_300, step: 165, glide: 650, card: 4_500, money: 380, other: 260 };
/** Uma jogada com muitas cenas não pode deixar a mesa olhando para o nada. */
const LONGEST_SCENE_MS = 9_000;
const RETRY_MS = 1_500;

function durationOf(event: GameEvent): number {
  switch (event.type) {
    case 'DICE_ROLLED':
      return SCENE_MS.dice;
    case 'PLAYER_MOVED':
      return event.mode === 'DIRECT' ? SCENE_MS.glide : SCENE_MS.step * ((event.to - event.from + 40) % 40);
    case 'CARD_DRAWN':
      return SCENE_MS.card;
    case 'MONEY':
      return SCENE_MS.money;
    default:
      return SCENE_MS.other;
  }
}

/**
 * Joga pelos bots da mesa e por quem sumiu e deixou um bot no lugar. Decide com o estado público, o mesmo que qualquer
 * navegador recebe, e joga por `play`, o caminho de todo mundo. Só há jogada se houver gente olhando: uma mesa de bots
 * sozinhos não gasta o servidor.
 */
export class BotPlayer {
  constructor(
    private readonly rng: Rng,
    /** Multiplica as esperas. Só os testes trocam, e só por código. */
    private readonly pace: number,
    private readonly play: (room: Room, move: BotMove) => Promise<void>,
  ) {}

  private table(room: Room): BotTable {
    const turn = room.game!.turn;
    return {
      isBot: (playerId) => room.isPlayedByBot(playerId),
      isStandIn: (playerId) => room.findMember(playerId)?.playedByBot === true,
      mayOffer: (fromId, propertyId) => room.botOffers.mayOffer(turn, fromId, propertyId),
      tuningOf: (playerId) => {
        const member = room.findMember(playerId);
        // No lugar de uma pessoa ele joga equilibrado, mesmo que ela se chame Saci.
        return styleOfBot(member?.isBot ? member.name : null).tuning;
      },
      now: Date.now(),
    };
  }

  /** Se algum bot tem o que fazer, sem pensar no quê: isto roda a cada mudança na mesa, inclusive na vez dos outros. */
  private hasMove(room: Room): boolean {
    if (room.isDiscarded || room.status !== 'PLAYING' || !room.game || room.connected.length === 0) return false;
    return plainBotMove(room.game, this.table(room)) !== null;
  }

  private choose(room: Room): BotMove | null {
    if (!this.hasMove(room)) return null;
    const view = toPublicState(room.game!);
    const table = this.table(room);
    // Duas recusas seguidas: a jogada preferida tem um defeito, e a mais simples tira a mesa dali.
    return room.botFailures > 1 ? plainBotMove(view, table) : nextBotMove(view, this.rng, table);
  }

  /** Quanto a tela ainda leva para mostrar o que acabou de acontecer. No leilão ela pula as animações. */
  noteScene(room: Room, events: readonly GameEvent[]): void {
    const now = steadyNow();
    if (room.game?.auction) {
      room.sceneEndsAt = now;
      return;
    }
    // Uma carta leva o mesmo tempo para ser lida em qualquer ritmo.
    const speed = room.settings.botDelayMs === FAST_BOT_DELAY_MS ? FAST_MOTION : 1;
    const scene = events.reduce((sum, event) => sum + durationOf(event) / (event.type === 'CARD_DRAWN' ? 1 : speed), 0);
    room.sceneEndsAt = Math.min(Math.max(now, room.sceneEndsAt) + scene, now + LONGEST_SCENE_MS);
  }

  /** Só um alarme por sala, refeito a cada mudança na mesa. */
  schedule(room: Room): void {
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    if (!this.hasMove(room)) return;
    const pause = room.botFailures > 0 ? RETRY_MS : room.settings.botDelayMs;
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      void room.queue.run(() => this.move(room));
    }, (Math.max(0, room.sceneEndsAt - steadyNow()) + pause) * this.pace);
  }

  private async move(room: Room): Promise<void> {
    const move = this.choose(room);
    if (!move) return;
    const { turn } = room.game!;
    try {
      await this.play(room, move);
      room.botFailures = 0;
      room.botOffers.note(turn, move);
    } catch (error) {
      // Com o banco fora do ar por horas, a mesma falha se repetiria a cada tentativa: vai para o log só a primeira.
      if (room.botFailures === 0) logError(error instanceof RuleError ? 'bot recusado' : 'bot', error, room.logContext);
      // Só uma recusa das regras pede outra jogada; com o banco fora do ar, a mesma jogada serve quando ele voltar.
      room.botFailures = error instanceof RuleError ? room.botFailures + 1 : 1;
    }
    this.schedule(room);
  }
}
