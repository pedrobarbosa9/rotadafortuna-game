import type { GameView, Money, PlayerId, PropertyId, Trade, TradeSide } from '@rota/shared';
import { getProperty, propertiesOf, redeemCost, transferFee } from '../core/selectors';
import { COMPANIES, getTitle, landsOfGroup } from '../data/titles';
import { companyMultiplier, rentTable } from './rent';

/** Quantas visitas de adversários entram na conta do aluguel que um título ainda pode render. */
const EXPECTED_VISITS = 3;
const AVERAGE_ROLL = 7;
/** Diferença, em relação ao lado maior, que ainda conta como troca equilibrada. */
const EVEN_PERCENT = 15;

type Terms = Pick<Trade, 'fromId' | 'toId' | 'offer' | 'request'>;

/** Uma visita a cada título de um grupo, ou a cada empresa, que a pessoa teria com estes títulos. */
function incomePerRound(state: GameView, owned: ReadonlySet<PropertyId>, sample: PropertyId): Money {
  const title = getTitle(sample);
  if (title.kind === 'COMPANY') {
    const mine = COMPANIES.filter(({ id }) => owned.has(id));
    return mine.reduce((sum, { feePerPoint }) => sum + feePerPoint, 0) * AVERAGE_ROLL * companyMultiplier(state, mine.length);
  }
  const lands = landsOfGroup(title.groupId);
  const isFull = lands.every(({ id }) => owned.has(id));
  return lands
    .filter(({ id }) => owned.has(id))
    .reduce((sum, land) => {
      const { basic, fullGroup } = rentTable(land, state.ruleset.economy);
      return sum + (isFull ? fullGroup : basic);
    }, 0);
}

/**
 * Quanto valem estes títulos na mão de alguém: preço de tabela e o aluguel que eles acrescentam ao que a pessoa já tem,
 * menos o que custa resgatar os hipotecados. Completar um grupo pesa, porque dobra o aluguel dos outros. Construções
 * não entram: um grupo construído não pode ser negociado.
 */
function titlesValue(state: GameView, holderId: PlayerId, ids: readonly PropertyId[], leaving: readonly PropertyId[]): Money {
  const others = new Set(propertiesOf(state, holderId).filter((id) => !ids.includes(id) && !leaving.includes(id)));
  const all = new Set([...others, ...ids]);
  const material = ids.reduce(
    (sum, id) => sum + getTitle(id).price - (getProperty(state, id).mortgaged ? redeemCost(state, id) : 0),
    0,
  );
  // Um título de cada grupo basta para a conta do grupo inteiro.
  const groups = new Map(
    ids.map((id) => {
      const title = getTitle(id);
      return [title.kind === 'LAND' ? title.groupId : title.kind, id];
    }),
  );
  const income = [...groups.values()].reduce(
    (sum, id) => sum + incomePerRound(state, all, id) - incomePerRound(state, others, id),
    0,
  );
  return material + income * EXPECTED_VISITS;
}

/**
 * Um lado da troca na mão de uma pessoa, já sem o que ela entrega na mesma troca. A carta guardada vale a fiança que
 * ela poupa.
 */
export function sideValue(state: GameView, holderId: PlayerId, side: TradeSide, given?: TradeSide): Money {
  const titles = titlesValue(state, holderId, side.propertyIds, given?.propertyIds ?? []);
  return side.cash + side.cardIds.length * state.ruleset.economy.bail + titles;
}

export interface TradeEstimate {
  /** O que sai de quem propõe. */
  offer: Money;
  /** O que sai de quem recebe a proposta. */
  request: Money;
  /** Quem leva a melhor, ou nulo se os dois lados se equivalem. */
  favors: PlayerId | null;
}

/**
 * Uma ideia do equilíbrio da troca, e não um veredicto: não sabe quem está sem dinheiro nem quem está perto de
 * ganhar. Cada lado vale a média entre o que é para quem o entrega e para quem o recebe: uma peça que completa o grupo
 * do outro vale mais do que parece na mão de quem a tem.
 */
export function tradeEstimate(state: GameView, { fromId, toId, offer, request }: Terms): TradeEstimate {
  const fees = (side: TradeSide): Money =>
    side.propertyIds.filter((id) => getProperty(state, id).mortgaged).reduce((sum, id) => sum + transferFee(state, id), 0);
  const worth = (side: TradeSide, giverId: PlayerId, takerId: PlayerId, back: TradeSide): Money =>
    Math.max(0, Math.round((sideValue(state, giverId, side) + sideValue(state, takerId, side, back)) / 2) - fees(side));
  const given = worth(offer, fromId, toId, request);
  const asked = worth(request, toId, fromId, offer);
  const isEven = Math.abs(given - asked) * 100 <= Math.max(given, asked) * EVEN_PERCENT;
  return { offer: given, request: asked, favors: isEven ? null : given > asked ? toId : fromId };
}
