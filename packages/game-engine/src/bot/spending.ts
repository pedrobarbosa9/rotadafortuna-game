import type { GameAction, GameView, LandTitle, Money, PlayerId, PropertyId } from '@rota/shared';
import { getPropertyActions } from '../availableActions';
import {
  activeOpponents,
  buildingSaleValue,
  buildingSteps,
  getPlayer,
  getProperty,
  hasReachedGoal,
  isBlockedByBuildings,
  levelAfterSale,
  mortgageValue,
  ownsGroup,
  propertiesOf,
  redeemCost,
} from '../core/selectors';
import { getSpace } from '../data/board';
import { getTitle } from '../data/titles';
import { contenders, minimumBid } from '../rules/auction';
import { rentFor } from '../rules/rent';
import { WAYS, stopsPerTurn } from './odds';
import { TUNING, imagine, type Appraiser, type Project } from './worth';

// --- Levantar dinheiro -----------------------------------------------------------

interface Source {
  action: GameAction;
  raised: Money;
  /** O que a posição da pessoa perde, além do dinheiro que entra. */
  loss: Money;
}

function sources(appraiser: Appraiser, playerId: PlayerId, ids: readonly PropertyId[]): Source[] {
  const { state } = appraiser;
  const before = appraiser.worthNow(playerId);
  return ids.flatMap((id): Source[] => {
    const title = getTitle(id);
    const actions = getPropertyActions(state, playerId, id);
    const found: Source[] = [];
    if (actions.mortgage.allowed) {
      const raised = mortgageValue(state, id);
      const after = imagine(state, { cash: { [playerId]: raised }, mortgaged: { [id]: true } });
      found.push({ action: { type: 'MORTGAGE', propertyId: id }, raised, loss: before - appraiser.worth(after, playerId) });
    }
    if (title.kind === 'LAND' && actions.sellBuilding.allowed) {
      const raised = buildingSaleValue(state, title);
      const level = levelAfterSale(state.ruleset.economy, getProperty(state, id).level);
      const after = imagine(state, { cash: { [playerId]: raised }, levels: { [id]: level } });
      found.push({ action: { type: 'SELL_BUILDING', propertyId: id }, raised, loss: before - appraiser.worth(after, playerId) });
    }
    return found;
  });
}

/** O jeito menos doloroso de chegar mais perto do que falta: o que menos estraga a posição por real levantado. */
export function raiseFunds(appraiser: Appraiser, playerId: PlayerId, missing: Money, ids?: readonly PropertyId[]): GameAction | null {
  const { state } = appraiser;
  const owned = ids ?? propertiesOf(state, playerId);
  const cost = ({ raised, loss }: Source): number => loss / Math.min(raised, Math.max(1, missing));
  const [best] = sources(appraiser, playerId, owned).sort((a, b) => cost(a) - cost(b));
  if (best) return best.action;
  // Só hotéis, e sem casas no banco para trocar por eles.
  const built = owned.find((id) => isBlockedByBuildings(state, id) && getProperty(state, id).level > 0);
  const title = built ? getTitle(built) : null;
  return title?.kind === 'LAND' ? { type: 'LIQUIDATE_GROUP', groupId: title.groupId } : null;
}

// --- Comprar e disputar ------------------------------------------------------------

const withTitle = (state: GameView, id: PropertyId, ownerId: PlayerId, price: Money): GameView =>
  imagine(state, { cash: { [ownerId]: -price }, owners: { [id]: ownerId } });

function completesGroup(state: GameView, id: PropertyId, playerId: PlayerId): boolean {
  const title = getTitle(id);
  return title.kind === 'LAND' && ownsGroup(withTitle(state, id, playerId, 0), playerId, title.groupId);
}

export function decidePurchase(appraiser: Appraiser, playerId: PlayerId): GameAction {
  const { state } = appraiser;
  const id = state.pendingPurchase!;
  const { price } = getTitle(id);
  const { cash } = getPlayer(state, playerId);
  const decline: GameAction = { type: 'DECLINE_PURCHASE' };
  const gain = appraiser.gain(withTitle(state, id, playerId, price), playerId);
  if (cash >= price) {
    // Ninguém mais tem dinheiro para disputar: no leilão o mesmo título sai por menos.
    const rival = Math.max(...activeOpponents(state, playerId).map((player) => player.cash));
    if (state.ruleset.auctionOnDecline && rival < price * 0.8) return decline;
    return gain > 0 ? { type: 'BUY' } : decline;
  }
  // Hipotecar para comprar só compensa por uma peça que completa um grupo.
  const loose = appraiser.loose(state, playerId);
  const reach = cash + loose.reduce((sum, item) => sum + mortgageValue(state, item), 0);
  if (!completesGroup(state, id, playerId) || gain <= 0 || reach < price) return decline;
  return raiseFunds(appraiser, playerId, price - cash, loose) ?? decline;
}

/** Lança enquanto ficar com o título valer mais do que vê-lo ir para quem está ganhando a disputa. */
export function decideBid(appraiser: Appraiser, playerId: PlayerId): GameAction {
  const { state } = appraiser;
  const { propertyId, highestBid } = state.auction!;
  const { price } = getTitle(propertyId);
  const minimum = minimumBid(state);
  const { cash } = getPlayer(state, playerId);
  const lost = highestBid ? withTitle(state, propertyId, highestBid.playerId, highestBid.amount) : state;
  const baseline = appraiser.share(lost, playerId);
  const isWorth = (amount: Money): boolean =>
    amount <= cash - Math.min(TUNING.pocket, cash / 2) && appraiser.share(withTitle(state, propertyId, playerId, amount), playerId) > baseline;
  if (!isWorth(minimum)) return { type: 'PASS_BID' };
  // Longe do preço, um salto poupa a mesa de uma escadinha de lances que todos dariam.
  const { minIncrement } = state.ruleset.economy.auction;
  const leap = Math.min(price * 0.6, minimum + 4 * minIncrement);
  const amount = Math.floor(leap / minIncrement) * minIncrement;
  const hasRival = contenders(state).some((id) => id !== playerId && getPlayer(state, id).cash > amount);
  return { type: 'BID', amount: amount > minimum && hasRival && isWorth(amount) ? amount : minimum };
}

// --- Investir ----------------------------------------------------------------------

/** O próximo passo de uma obra: resgatar o que a trava e depois construir no terreno mais baixo ou, entre iguais, no que cobra mais. */
function nextStep(state: GameView, playerId: PlayerId, { lands, steps }: Project): { action: GameAction; cost: Money } | null {
  const pledged = lands.find(({ id }) => getProperty(state, id).mortgaged);
  if (pledged) return { action: { type: 'REDEEM', propertyId: pledged.id }, cost: redeemCost(state, pledged.id) };
  const stepsOf = (id: PropertyId): number => buildingSteps(state.ruleset.economy, getProperty(state, id).level);
  const [next] = lands
    .filter(({ id }) => stepsOf(id) < steps)
    .sort((a, b) => stepsOf(a.id) - stepsOf(b.id) || b.price - a.price);
  return next && isBuildable(state, playerId, next) ? { action: { type: 'BUILD', propertyId: next.id }, cost: next.buildCost } : null;
}

/** Permitido pelas regras, ou impedido só pelo dinheiro que ainda se pode levantar. */
const isBuildable = (state: GameView, playerId: PlayerId, { id, buildCost }: LandTitle): boolean =>
  getPropertyActions(state, playerId, id).build.allowed || getPlayer(state, playerId).cash < buildCost;

export function invest(appraiser: Appraiser, playerId: PlayerId): GameAction | null {
  const { state } = appraiser;
  // Na meta, basta esperar a próxima vez: construir vale metade do que custa, e jogaria a vitória fora.
  if (hasReachedGoal(state, playerId)) return null;
  const { cash } = getPlayer(state, playerId);
  const budget = appraiser.affordable(state, playerId);
  const visit = appraiser.visitProject(state, playerId, budget);
  const projects = appraiser.projects(state, playerId, budget);
  for (const project of visit ? [visit, ...projects] : projects) {
    const step = nextStep(state, playerId, project);
    if (!step) continue;
    if (cash - step.cost >= TUNING.pocket) return step.action;
    // Um terreno solto hipotecado rende menos do que uma casa a mais em um grupo completo.
    const loose = appraiser.loose(state, playerId).filter((id) => !project.lands.some((own) => own.id === id));
    const funds = raiseFunds(appraiser, playerId, step.cost + TUNING.pocket - cash, loose);
    if (funds) return funds;
  }
  // Com uma obra pela frente, o dinheiro espera por ela.
  return projects.length > 0 ? null : redeemSomething(appraiser, playerId);
}

function redeemSomething(appraiser: Appraiser, playerId: PlayerId): GameAction | null {
  const { state } = appraiser;
  const { cash } = getPlayer(state, playerId);
  const spare = cash - appraiser.need(state, playerId) - TUNING.pocket;
  const before = appraiser.worthNow(playerId);
  const [best] = propertiesOf(state, playerId)
    .filter((id) => getProperty(state, id).mortgaged && redeemCost(state, id) <= spare)
    .map((id) => {
      const after = imagine(state, { cash: { [playerId]: -redeemCost(state, id) }, mortgaged: { [id]: false } });
      return { id, gain: (appraiser.worth(after, playerId) - before) / redeemCost(state, id) };
    })
    .filter(({ gain }) => gain > 0)
    .sort((a, b) => b.gain - a.gain);
  return best ? { type: 'REDEEM', propertyId: best.id } : null;
}

// --- Detenção ----------------------------------------------------------------------

/**
 * Se vale pagar para sair agora. No começo há títulos livres a comprar lá fora; com o tabuleiro construído, a detenção é
 * o lugar mais barato dele, e quem está preso continua recebendo.
 */
export function wantsOut(appraiser: Appraiser, playerId: PlayerId): boolean {
  const { state } = appraiser;
  const { position, cash } = getPlayer(state, playerId);
  const { salary } = state.ruleset.economy;
  const worth = appraiser.worthNow(playerId);
  let balance = 0;
  WAYS.forEach((ways, sum) => {
    if (ways === 0) return;
    const at = (position + sum) % 40;
    const space = getSpace(at);
    if (!('propertyId' in space)) return;
    const { ownerId } = getProperty(state, space.propertyId);
    // O primeiro lançamento sai daqui; o seguinte, de uma casa qualquer.
    const chance = ways / 36 + stopsPerTurn(at);
    if (ownerId === null) {
      const { price } = getTitle(space.propertyId);
      if (price > cash) return;
      const gain = appraiser.gain(withTitle(state, space.propertyId, playerId, price), playerId);
      balance += chance * Math.max(0, gain) * worth;
    } else if (ownerId !== playerId) balance -= chance * rentFor(state, space.propertyId, sum);
  });
  // Dois turnos parado são quase meia volta sem salário.
  return balance + salary * 0.4 > state.ruleset.economy.bail;
}
