import type { GameAction, GameView, GroupId, Money, PlayerId, PropertyId, Trade, TradeSide } from '@rota/shared';
import { activeOpponents, getPlayer, getProperty, isBlockedByBuildings, ownsGroup, propertiesOf } from '../core/selectors';
import { GROUPS, getTitle, landsOfGroup } from '../data/titles';
import { isForSale } from '../rules/forSale';
import { checkPropose, checkTradeTerms } from '../rules/trade';
import { tradeEstimate } from '../rules/valuation';
import type { Tuning } from './tuning';
import { afterDeal, type Appraiser, type Deal } from './worth';

/** O quanto uma proposta recusada passou longe: por pouco, por muito, ou nem com tudo o que a pessoa tem em caixa. */
export type TradeRemark = 'CLOSE' | 'FAR' | 'NEVER';
/** Até que parte do preço dele ainda é "por pouco". */
const CLOSE_SHARE = 0.2;

/** As ofertas em dinheiro são números redondos, como os de uma pessoa. */
const ROUND: Money = 10_000;
const MOST_MISSING = 2;

export const tradeSide = (cash: Money = 0, propertyIds: PropertyId[] = []): TradeSide => ({ cash, propertyIds, cardIds: [] });

const groupOf = (id: PropertyId): GroupId | null => {
  const title = getTitle(id);
  return title.kind === 'LAND' ? title.groupId : null;
};

/** Um negócio só em dinheiro e títulos, com a diferença paga por quem propõe (positiva) ou por quem recebe. */
function dealOf(fromId: PlayerId, toId: PlayerId, gives: PropertyId[], takes: PropertyId[], cash: Money): Deal {
  return { fromId, toId, offer: tradeSide(Math.max(0, cash), gives), request: tradeSide(Math.max(0, -cash), takes) };
}

/** Títulos soltos que entram na conta de cada proposta. Os outros quase nunca mudam a resposta, e custam tempo. */
const MOST_SPARES = 5;

export class Dealer {
  private readonly bestSpares = new Map<PlayerId, PropertyId[]>();

  constructor(private readonly appraiser: Appraiser) {}

  private get state(): GameView {
    return this.appraiser.state;
  }

  private get tuning(): Tuning {
    return this.appraiser.tuning;
  }

  private gainOf(playerId: PlayerId, deal: Deal): number {
    return this.appraiser.gain(afterDeal(this.state, deal), playerId, [deal.fromId, deal.toId]);
  }

  /**
   * Se há o que dividir. O dinheiro só passa o ganho de um lado para o outro: uma troca que encolhe a soma dos dois não
   * fica boa por preço nenhum. A folga cobre o que o dinheiro muda no que cada um consegue construir.
   */
  private isPromising(fromId: PlayerId, toId: PlayerId, gives: PropertyId[], takes: PropertyId[]): boolean {
    const view = afterDeal(this.state, dealOf(fromId, toId, gives, takes, 0));
    const before = this.appraiser.worthNow(fromId) + this.appraiser.worthNow(toId);
    return this.appraiser.worth(view, fromId) + this.appraiser.worth(view, toId) > before * 0.98;
  }

  accepts(trade: Trade): boolean {
    const { cash } = getPlayer(this.state, trade.toId);
    const after = getPlayer(afterDeal(this.state, trade), trade.toId).cash;
    // Pagar bem por uma peça não pode deixá-lo sem o dinheiro do próximo aluguel.
    if (after < cash && after < this.tuning.pocket) return false;
    return this.gainOf(trade.toId, trade) >= this.tuning.accept;
  }

  /**
   * O melhor negócio que ele consegue imaginar com alguém: junta o que falta de um grupo dele e oferece o que tem pouco
   * uso na mão dele, mais o dinheiro que torna a troca boa também para o outro lado.
   */
  propose(playerId: PlayerId, mayAsk: (toId: PlayerId, takes: PropertyId[]) => boolean): GameAction | null {
    if (checkPropose(this.state, playerId)) return null;
    let best: { deal: Deal; gain: number } | null = null;
    for (const { id: toId } of activeOpponents(this.state, playerId)) {
      // Uma proposta por vez para cada pessoa: a tela dela não vira uma fila de respostas.
      if (this.state.trades.some((trade) => trade.toId === toId || trade.fromId === toId)) continue;
      for (const takes of this.wishes(playerId, toId)) {
        if (!mayAsk(toId, takes)) continue;
        // Quem pôs a placa quer ouvir: basta não ser ruim para ninguém, sem precisar compensar o incômodo de perguntar.
        const isInvited = takes.every((id) => isForSale(this.state, id));
        const least = isInvited ? 0 : this.tuning.want;
        for (const gives of this.spares(playerId, toId, takes)) {
          const deal = this.isPromising(playerId, toId, gives, takes) ? this.settle(playerId, toId, gives, takes, isInvited ? 0 : this.tuning.leave) : null;
          if (!deal) continue;
          const gain = this.gainOf(playerId, deal);
          if (gain >= least && (!best || gain > best.gain)) best = { deal, gain };
        }
      }
    }
    if (!best) return null;
    const { toId, offer, request } = best.deal;
    return { type: 'PROPOSE_TRADE', toId, offer, request, acknowledgeMortgages: true };
  }

  /** O que pedir a alguém: o que falta para completar um grupo, se está tudo com essa pessoa, e o que ela pôs à venda. */
  private wishes(playerId: PlayerId, toId: PlayerId): PropertyId[][] {
    const signs = this.state.forSale.filter((id) => this.canMove(id, toId)).map((id) => [id]);
    const missingPieces = GROUPS.flatMap(({ id }) => {
      const lands = landsOfGroup(id);
      const missing = lands.filter((land) => getProperty(this.state, land.id).ownerId !== playerId).map((land) => land.id);
      const isOneTrade = missing.length > 0 && missing.length < lands.length && missing.length <= MOST_MISSING;
      return isOneTrade && missing.every((land) => this.canMove(land, toId)) ? [missing] : [];
    });
    return [...missingPieces, ...signs];
  }

  /** O que oferecer: nada além de dinheiro, um título que não faz falta, ou o que completa um grupo do outro. */
  private spares(playerId: PlayerId, toId: PlayerId, takes: PropertyId[]): PropertyId[][] {
    const wanted = new Set(takes.map(groupOf));
    const isOther = (id: PropertyId): boolean => !wanted.has(groupOf(id));
    const movable = this.movable(playerId).filter(isOther);
    const completing = GROUPS.flatMap(({ id }) => {
      const mine = movable.filter((land) => groupOf(land) === id);
      const isWhole = landsOfGroup(id).every((land) => mine.includes(land.id) || getProperty(this.state, land.id).ownerId === toId);
      return mine.length === 2 && isWhole && mine.length < landsOfGroup(id).length ? [mine] : [];
    });
    return [[], ...this.useful(playerId, toId).filter(isOther).map((id) => [id]), ...completing];
  }

  private movable(playerId: PlayerId): PropertyId[] {
    return propertiesOf(this.state, playerId).filter((id) => {
      const group = groupOf(id);
      return this.canMove(id, playerId) && !(group && ownsGroup(this.state, playerId, group));
    });
  }

  /** O que vale mais na mão do outro do que na dele, do mais para o menos. */
  private useful(playerId: PlayerId, toId: PlayerId): PropertyId[] {
    const known = this.bestSpares.get(toId);
    if (known) return known;
    const surplus = (id: PropertyId): number => {
      const view = afterDeal(this.state, dealOf(playerId, toId, [id], [], 0));
      return this.appraiser.worth(view, playerId) + this.appraiser.worth(view, toId);
    };
    const ranked = this.movable(playerId)
      .map((id) => ({ id, value: surplus(id) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, MOST_SPARES)
      .map(({ id }) => id);
    this.bestSpares.set(toId, ranked);
    return ranked;
  }

  private canMove(id: PropertyId, ownerId: PlayerId): boolean {
    return getProperty(this.state, id).ownerId === ownerId && !isBlockedByBuildings(this.state, id);
  }

  /**
   * O menor dinheiro que faz o outro lado sair ganhando. Null se nem tudo que ele pode pagar bastaria. Entre dois, o que
   * um ganha o outro perde: ali basta a estimativa de troca não pender para quem propõe.
   */
  private settle(fromId: PlayerId, toId: PlayerId, gives: PropertyId[], takes: PropertyId[], leave: number): Deal | null {
    const isDuel = activeOpponents(this.state, fromId).length === 1;
    const at = (steps: number): Deal => dealOf(fromId, toId, gives, takes, steps * ROUND);
    const isGood = (steps: number): boolean => {
      const { favors } = tradeEstimate(this.state, at(steps));
      return isDuel ? favors === toId : favors !== fromId && this.gainOf(toId, at(steps)) >= leave;
    };
    let high = Math.floor((getPlayer(this.state, fromId).cash - this.tuning.pocket) / ROUND);
    let low = -Math.max(0, Math.floor((getPlayer(this.state, toId).cash - this.tuning.pocket) / ROUND));
    if (high < low || !isGood(high)) return null;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (isGood(middle)) high = middle;
      else low = middle + 1;
    }
    const deal = at(high);
    return checkTradeTerms(this.state, deal) ? null : deal;
  }

  /** Quanto falta para ele aceitar, em palavras. Não diz o preço: só para que lado e com que força tentar de novo. */
  remarkOn(trade: Trade): TradeRemark {
    const { offer } = trade;
    const withMore = (steps: number): Trade => ({ ...trade, offer: { ...offer, cash: offer.cash + steps * ROUND } });
    const isGood = (steps: number): boolean => this.accepts(withMore(steps));
    let low = 0;
    let high = Math.floor((getPlayer(this.state, trade.fromId).cash - offer.cash) / ROUND);
    // Pista de que o caminho é oferecer um título, e não mais dinheiro.
    if (high < 0 || !isGood(high)) return 'NEVER';
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (isGood(middle)) high = middle;
      else low = middle + 1;
    }
    const missing = high * ROUND;
    const given = offer.cash + offer.propertyIds.reduce((sum, id) => sum + getTitle(id).price, 0);
    return missing <= Math.max(2 * ROUND, (given + missing) * CLOSE_SHARE) ? 'CLOSE' : 'FAR';
  }

  /** A mesma troca com o dinheiro que a tornaria boa para ele. Null se nenhum valor resolve. */
  counter({ fromId, toId, offer, request }: Trade): GameAction | null {
    if (offer.cardIds.length + request.cardIds.length > 0 || checkPropose(this.state, toId)) return null;
    // Agora é ele quem propõe: o que a pessoa entregava, ele pede.
    const at = (steps: number): Deal => dealOf(toId, fromId, request.propertyIds, offer.propertyIds, steps * ROUND);
    const isGood = (steps: number): boolean => this.gainOf(toId, at(steps)) >= this.tuning.want;
    const asked = Math.ceil((request.cash - offer.cash) / ROUND);
    let low = -Math.max(0, Math.floor((getPlayer(this.state, fromId).cash - this.tuning.pocket) / ROUND));
    let high = Math.min(asked, Math.floor((getPlayer(this.state, toId).cash - this.tuning.pocket) / ROUND));
    if (high < low || !isGood(low)) return null;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (isGood(middle)) low = middle;
      else high = middle - 1;
    }
    const deal = at(low);
    // Um preço que só ele acharia justo não é uma contraproposta: é um não.
    if (checkTradeTerms(this.state, deal) || this.gainOf(fromId, deal) < 0) return null;
    return { type: 'PROPOSE_TRADE', toId: fromId, offer: deal.offer, request: deal.request, acknowledgeMortgages: true };
  }
}
