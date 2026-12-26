import { percentOf, type GameView, type GroupId, type LandTitle, type Money, type PlayerId, type PropertyId, type Title, type TradeSide } from '@rota/shared';
import {
  activePlayers,
  buildingSteps,
  getPlayer,
  getProperty,
  netWorth,
  ownsGroup,
  redeemCost,
  transferFee,
} from '../core/selectors';
import { timeLeft } from '../core/timer';
import { BOARD, BOARD_SIZE } from '../data/board';
import { GROUPS, LANDS, TITLES, getTitle, landsOfGroup } from '../data/titles';
import { FESTIVAL_RENT_MULTIPLIER, isInFestival } from '../rules/festival';
import { rentFor, rentTable, usualRent } from '../rules/rent';
import { WAYS, stopsPerTurn } from './odds';

/**
 * Os números que definem o jeito de jogar. Saíram de torneios entre versões do bot (docs/ECONOMY.md), e não de regras do
 * jogo.
 */
export const TUNING = {
  /** Visitas de adversários que entram na conta de aluguel de uma partida sem hora para acabar. */
  horizon: 37,
  /** Quanto pesa a obra que hoje não cabe no dinheiro, mas vai caber: um grupo inteiro não deixa de ser perigoso. */
  someday: 0.6,
  /** O dinheiro que uma pessoa costuma juntar para uma obra dessas. Um grupo caro demais nunca sai do papel. */
  savings: 500_000,
  /** Quanto vale um título parado, sobre o preço: dá para hipotecar, trocar e impedir o grupo de alguém. */
  titleWorth: 0.85,
  buildingWorth: 0.6,
  /** Chance de conseguir uma peça que falta: livre, dividida entre quem pode chegar antes, ou já com outra pessoa. */
  hopeFree: 0.75,
  hopeOwned: 0.07,
  /** Quantos desvios acima do gasto esperado ficam guardados para aluguéis. */
  caution: 1,
  /** Quanto do que ainda se pode hipotecar conta como dinheiro: resgatar custa juros, e até lá o título não cobra. */
  trust: 0.5,
  /** Quanto pesa cada real que falta nessa reserva. */
  fear: 0.5,
  /** Menos do que isto em caixa e qualquer carta já vira dívida. */
  pocket: 45_000,
  // Quanto a parte de cada um na mesa precisa crescer para um negócio valer a pena, em relação ao que já é.
  /** Para o bot aceitar o que lhe propõem. */
  accept: 0.01,
  /** O que ele deixa para o outro lado, para a proposta ter chance de ser aceita. */
  leave: 0.03,
  /** O que ele precisa ganhar para se dar ao trabalho de propor. */
  want: 0.03,
};

const AVERAGE_ROLL = 7;
const TURNS_PER_LAP = 40 / 8.2;
/** Ritmo suposto antes de haver turnos bastantes para medir, e o mais lento que se admite: uma pausa não é ritmo. */
const USUAL_TURN_MS = 20_000;
const SLOWEST_TURN_MS = 60_000;

interface Square {
  title: Title;
  position: number;
}
const SQUARES: readonly Square[] = BOARD.flatMap((space) =>
  'propertyId' in space ? [{ title: getTitle(space.propertyId), position: space.position }] : [],
);

interface Reading {
  cash: Money;
  mine: Square[];
  /** Quantos terrenos de cada grupo. */
  held: Record<GroupId, number>;
  loose: Square[];
  collateral: Money;
  need: Money;
}

/** Um passo de construção que cabe no dinheiro: o grupo inteiro até um nível, ou um terreno sozinho. */
export interface Project {
  lands: readonly LandTitle[];
  /** Construções por terreno no fim da obra, contando o hotel como uma. */
  steps: number;
  cost: Money;
  /** O que ela rende além do que custa. */
  gain: Money;
}

/** Terrenos que sobem juntos. */
interface Site {
  lands: readonly LandTitle[];
  /** O que falta pagar de hipoteca antes de construir. */
  redeem: Money;
  hasGroup: boolean;
}

/** Com menos gente, a partida leva mais rodadas para render o mesmo aluguel. */
const longRun = (players: number): number => TUNING.horizon / Math.max(1, players - 1);

/** Quanto falta para a partida acabar, em rodadas. O relógio e a meta encurtam o que ainda dá para render. */
function roundsAhead(state: GameView, now: number | null): number {
  const players = activePlayers(state);
  let rounds = longRun(players.length);
  if (state.clock && now !== null) {
    const pace = state.turn < 2 * players.length ? USUAL_TURN_MS : Math.min(SLOWEST_TURN_MS, Math.max(1, now - state.startedAt) / state.turn);
    rounds = Math.min(rounds, timeLeft(state.clock, now) / pace / players.length);
  }
  if (state.worthGoal !== null) {
    const leader = Math.max(...players.map(({ id }) => netWorth(state, id)));
    const played = Math.max(4, state.turn / players.length);
    const growth = Math.max(state.ruleset.economy.salary / 3, (leader - state.ruleset.economy.startingCash) / played);
    rounds = Math.min(rounds, Math.max(1, (state.worthGoal - leader) / growth));
  }
  return rounds;
}

/**
 * Quanto a posição de cada pessoa promete, em dinheiro: caixa, títulos, aluguéis das próximas rodadas e o que dá para
 * construir. Usa só o que está à vista de todos, e nenhuma conta depende de quem é bot.
 */
export class Appraiser {
  readonly rounds: number;
  /** A partida acaba por patrimônio logo: aí título e construção valem o que contam na classificação. */
  private readonly isScored: boolean;
  private readonly visits = new Map<PlayerId, Record<PropertyId, number>>();
  private readonly rents = new Map<PropertyId, { empty: Money; doubled: Money; built: readonly Money[] }>();
  private readonly today = new Map<PlayerId, Money>();

  constructor(
    readonly state: GameView,
    now: number | null,
  ) {
    this.rounds = roundsAhead(state, now);
    this.isScored = this.rounds < longRun(activePlayers(state).length);
    for (const owner of activePlayers(state)) {
      const visits: Record<PropertyId, number> = {};
      for (const { id } of TITLES) visits[id] = 0;
      for (const visitor of activePlayers(state)) if (visitor.id !== owner.id) this.addVisits(visits, visitor.id);
      this.visits.set(owner.id, visits);
    }
    for (const land of LANDS) {
      const { basic, fullGroup, built } = rentTable(land, state.ruleset.economy);
      this.rents.set(land.id, { empty: basic, doubled: fullGroup, built: built.map(({ rent }) => rent) });
    }
  }

  /** Paradas esperadas de uma pessoa em cada título: o próximo lançamento sai de onde ela está; os outros, da média. */
  private addVisits(visits: Record<PropertyId, number>, visitorId: PlayerId): void {
    const { position, jailed } = getPlayer(this.state, visitorId);
    const { festival } = this.state;
    const partyRounds = festival ? Math.min(this.rounds, festival.turnsLeft / activePlayers(this.state).length) : 0;
    for (const { title, position: at } of SQUARES) {
      const ways = WAYS[(at - position + BOARD_SIZE) % BOARD_SIZE] ?? 0;
      const within = (rounds: number): number =>
        (Math.min(1, rounds) * ways * (jailed ? 0.5 : 1)) / 36 + Math.max(0, rounds - 1) * stopsPerTurn(at);
      visits[title.id]! += within(this.rounds);
      // Uma parada durante a festa rende mais: conta como mais de uma.
      if (title.kind === 'LAND' && isInFestival(this.state, title.groupId)) visits[title.id]! += (FESTIVAL_RENT_MULTIPLIER - 1) * within(partyRounds);
    }
  }

  private visitsTo(ownerId: PlayerId, id: PropertyId): number {
    return this.visits.get(ownerId)?.[id] ?? 0;
  }

  // --- O que a pessoa tem e o que pode perder ----------------------------------

  /** Uma passada só pelo tabuleiro: isto roda milhares de vezes em cada decisão de troca. */
  private read(view: GameView, playerId: PlayerId): Reading {
    const { position, cash } = view.players[playerId]!;
    const { buildRule, economy } = view.ruleset;
    const held: Record<GroupId, number> = {};
    const mine: Square[] = [];
    let expected = 0;
    let square = 0;
    for (const item of SQUARES) {
      const { ownerId, mortgaged } = view.properties[item.title.id]!;
      if (ownerId === playerId) {
        mine.push(item);
        if (item.title.kind === 'LAND') held[item.title.groupId] = (held[item.title.groupId] ?? 0) + 1;
      } else if (ownerId && !mortgaged) {
        const rent = rentFor(view, item.title.id, AVERAGE_ROLL);
        const chance = (WAYS[(item.position - position + BOARD_SIZE) % BOARD_SIZE] ?? 0) / 36 + stopsPerTurn(item.position);
        expected += chance * rent;
        square += chance * rent * rent;
      }
    }
    // Hipotecáveis sem parar uma obra: nem de grupo completo, nem com construção.
    const loose = mine.filter(({ title }) => {
      const { mortgaged, level } = view.properties[title.id]!;
      if (mortgaged || level > 0) return false;
      return title.kind === 'COMPANY' || buildRule === 'ANY_LAND' || held[title.groupId]! < landsOfGroup(title.groupId).length;
    });
    const collateral = TUNING.trust * loose.reduce((sum, { title }) => sum + percentOf(title.price, economy.mortgagePercent), 0);
    const need = Math.max(TUNING.pocket, Math.round(expected + TUNING.caution * Math.sqrt(square)));
    return { cash, mine, held, loose, collateral, need };
  }

  /** O que convém poder pagar nos próximos dois turnos: o gasto esperado e uma folga que cresce com o maior susto. */
  need(view: GameView, playerId: PlayerId): Money {
    return this.read(view, playerId).need;
  }

  /** Títulos que se pode hipotecar sem parar uma obra. */
  loose(view: GameView, playerId: PlayerId): PropertyId[] {
    return this.read(view, playerId).loose.map(({ title }) => title.id);
  }

  /** Quanto dá para gastar sem ficar à mercê do próximo aluguel, contando o que ainda se pode hipotecar. */
  affordable(view: GameView, playerId: PlayerId): Money {
    const { cash, collateral, need } = this.read(view, playerId);
    return cash + collateral - need;
  }

  // --- Obras -----------------------------------------------------------------

  private rentAtStep(land: LandTitle, steps: number, hasGroup: boolean): Money {
    const { empty, doubled, built } = this.rents.get(land.id)!;
    return steps === 0 ? (hasGroup ? doubled : empty) : built[steps - 1]!;
  }

  /** A melhor obra em um conjunto de terrenos que sobem juntos, dentro do dinheiro e do estoque. */
  private bestProject(view: GameView, ownerId: PlayerId, lands: readonly LandTitle[], budget: Money, hasGroup: boolean, onlyOne = false): Project | null {
    const { economy } = view.ruleset;
    const keeps = this.isScored ? economy.buildingSalePercent / 100 : TUNING.buildingWorth;
    const now = lands.map((land) => buildingSteps(economy, getProperty(view, land.id).level));
    const top = onlyOne ? Math.min(economy.housesPerHotel + 1, now[0]! + 1) : economy.housesPerHotel + 1;
    let best: Project | null = null;
    for (let steps = Math.min(...now) + 1; steps <= top; steps++) {
      let cost = 0;
      let gain = 0;
      let pieces = 0;
      lands.forEach((land, i) => {
        const from = now[i]!;
        if (from >= steps) return;
        cost += (steps - from) * land.buildCost;
        gain += this.visitsTo(ownerId, land.id) * (this.rentAtStep(land, steps, hasGroup) - this.rentAtStep(land, from, hasGroup));
        pieces += steps - from;
      });
      if (cost > budget) break;
      if (steps <= economy.housesPerHotel && pieces > view.bank.houses) break;
      if (steps > economy.housesPerHotel && lands.length > view.bank.hotels) break;
      gain -= cost * (1 - keeps);
      if (gain > 0 && (!best || gain > best.gain)) best = { lands, steps, cost, gain };
    }
    return best;
  }

  /** Conjuntos de terrenos em que a pessoa pode construir. Com hipoteca no grupo, só depois do resgate. */
  private sites(view: GameView, playerId: PlayerId): Site[] {
    const { buildRule } = view.ruleset;
    const mine = (land: LandTitle): boolean => getProperty(view, land.id).ownerId === playerId;
    const redeemOf = (lands: readonly LandTitle[]): Money =>
      lands.reduce((sum, { id }) => sum + (getProperty(view, id).mortgaged ? redeemCost(view, id) : 0), 0);
    if (buildRule === 'ANY_LAND') {
      return LANDS.filter(mine).map((land) => ({ lands: [land], redeem: redeemOf([land]), hasGroup: ownsGroup(view, playerId, land.groupId) }));
    }
    return GROUPS.filter(({ id }) => ownsGroup(view, playerId, id)).map(({ id }) => {
      const lands = landsOfGroup(id);
      return { lands, redeem: redeemOf(lands), hasGroup: true };
    });
  }

  /** O que construir agora, começando pelo que rende mais por real. */
  projects(view: GameView, playerId: PlayerId, budget: Money): Project[] {
    let left = budget;
    const open = this.sites(view, playerId);
    const chosen: Project[] = [];
    while (open.length > 0) {
      const ranked = open
        .map((site) => ({ site, project: this.bestProject(view, playerId, site.lands, left - site.redeem, site.hasGroup) }))
        .filter((item): item is { site: (typeof open)[number]; project: Project } => item.project !== null)
        .sort((a, b) => b.project.gain / b.project.cost - a.project.gain / a.project.cost);
      const [first] = ranked;
      if (!first) break;
      chosen.push(first.project);
      left -= first.project.cost + first.site.redeem;
      open.splice(open.indexOf(first.site), 1);
    }
    return chosen;
  }

  /** Na mesa em que se constrói onde se para: vale a pena aproveitar esta parada? */
  visitProject(view: GameView, playerId: PlayerId, budget: Money): Project | null {
    const land = LANDS.find(({ id }) => id === view.openVisit);
    if (!land || getProperty(view, land.id).mortgaged) return null;
    return this.bestProject(view, playerId, [land], budget, ownsGroup(view, playerId, land.groupId), true);
  }

  // --- Valor de uma posição --------------------------------------------------

  /** Chance de a pessoa ainda juntar o que falta de um grupo. */
  private hope(view: GameView, playerId: PlayerId, lands: readonly LandTitle[]): number {
    const rivals = activePlayers(view).length;
    return lands.reduce((chance, { id }) => {
      const { ownerId } = getProperty(view, id);
      if (ownerId === playerId) return chance;
      return chance * (ownerId === null ? TUNING.hopeFree / rivals + TUNING.hopeOwned / 2 : TUNING.hopeOwned);
    }, 1);
  }

  /** O que a obra renderia quando houver dinheiro para ela. */
  private somedayGain(view: GameView, playerId: PlayerId, lands: readonly LandTitle[], budget: Money, hasGroup: boolean): Money {
    return (this.bestProject(view, playerId, lands, budget + TUNING.savings, hasGroup)?.gain ?? 0) * TUNING.someday;
  }

  /** O que ainda dá para construir, com o dinheiro que a pessoa tem e o que deve entrar. */
  private potential(view: GameView, playerId: PlayerId, { cash, collateral, need, held }: Reading): Money {
    const income = (view.ruleset.economy.salary * 0.5 * this.rounds) / TURNS_PER_LAP;
    const budget = Math.max(0, cash + collateral - need + income);
    let left = budget;
    let total = 0;
    const perReal = (project: Project | null): number => (project ? project.gain / project.cost : 0);
    const best = ({ lands, redeem, hasGroup }: Site): Project | null => this.bestProject(view, playerId, lands, left - redeem, hasGroup);
    const ranked = this.sites(view, playerId).map((site) => ({ site, first: best(site) }));
    ranked.sort((a, b) => perReal(b.first) - perReal(a.first));
    ranked.forEach(({ site, first }, i) => {
      const project = i === 0 ? first : best(site);
      total += Math.max(project?.gain ?? 0, this.somedayGain(view, playerId, site.lands, budget, site.hasGroup));
      if (project) left -= project.cost + site.redeem;
    });
    if (view.ruleset.buildRule === 'ANY_LAND') return total;
    // Grupos pela metade valem o que valeriam inteiros, na medida da chance de completá-los.
    for (const [groupId, count] of Object.entries(held)) {
      const lands = landsOfGroup(groupId);
      if (count === lands.length) continue;
      const now = this.bestProject(view, playerId, lands, budget, true)?.gain ?? 0;
      total += Math.max(now, this.somedayGain(view, playerId, lands, budget, true)) * this.hope(view, playerId, lands);
    }
    return total;
  }

  worth(view: GameView, playerId: PlayerId): Money {
    const { economy } = view.ruleset;
    const reading = this.read(view, playerId);
    const titleWorth = this.isScored ? 1 : TUNING.titleWorth;
    const buildingWorth = this.isScored ? economy.buildingSalePercent / 100 : TUNING.buildingWorth;
    let total = reading.cash + view.players[playerId]!.heldCards.length * economy.bail * 0.5;
    for (const { title } of reading.mine) {
      const { mortgaged, level } = view.properties[title.id]!;
      total += title.price * titleWorth;
      if (mortgaged) total -= redeemCost(view, title.id);
      else total += this.visitsTo(playerId, title.id) * usualRent(view, title.id, AVERAGE_ROLL);
      if (title.kind === 'LAND') total += buildingSteps(economy, level) * title.buildCost * buildingWorth;
    }
    total += this.potential(view, playerId, reading);
    const short = reading.need - reading.cash - reading.collateral;
    if (short > 0) total -= short * TUNING.fear;
    // Quem ainda joga nunca vale nada: a parte de cada um é uma divisão.
    return Math.max(10_000, total);
  }

  /** O valor na mesa como ela está, calculado uma vez só. */
  worthNow(playerId: PlayerId): Money {
    const known = this.today.get(playerId);
    if (known !== undefined) return known;
    const worth = this.worth(this.state, playerId);
    this.today.set(playerId, worth);
    return worth;
  }

  /**
   * A parte da mesa que é desta pessoa: o melhor palpite sobre quem está ganhando. `changed` são as pessoas cuja
   * situação mudou de verdade; o valor das outras é o de agora.
   */
  share(view: GameView, playerId: PlayerId, changed: readonly PlayerId[] = this.state.order): number {
    let all = 0;
    let own = 0;
    for (const { id } of activePlayers(view)) {
      const worth = view !== this.state && changed.includes(id) ? this.worth(view, id) : this.worthNow(id);
      all += worth;
      if (id === playerId) own = worth;
    }
    return own / all;
  }

  /** Quanto a parte da pessoa cresce se a mesa ficar assim: 0,05 é uma fatia 5% maior. */
  gain(view: GameView, playerId: PlayerId, changed?: readonly PlayerId[]): number {
    return this.share(view, playerId, changed) / this.share(this.state, playerId) - 1;
  }
}

// --- E se...? ------------------------------------------------------------------

type Changes = { cash?: Record<PlayerId, Money>; owners?: Record<PropertyId, PlayerId>; mortgaged?: Record<PropertyId, boolean>; levels?: Record<PropertyId, number> };

/** A mesa como ficaria. Serve só para avaliar: quem muda a partida é o mecanismo. */
export function imagine(state: GameView, { cash = {}, owners = {}, mortgaged = {}, levels = {} }: Changes): GameView {
  const players = { ...state.players };
  for (const [id, change] of Object.entries(cash)) players[id] = { ...players[id]!, cash: players[id]!.cash + change };
  const properties = { ...state.properties };
  for (const [id, ownerId] of Object.entries(owners)) properties[id] = { ...properties[id]!, ownerId };
  for (const [id, value] of Object.entries(mortgaged)) properties[id] = { ...properties[id]!, mortgaged: value };
  for (const [id, level] of Object.entries(levels)) properties[id] = { ...properties[id]!, level };
  return { ...state, players, properties };
}

export interface Deal {
  fromId: PlayerId;
  toId: PlayerId;
  offer: TradeSide;
  request: TradeSide;
}

export function afterDeal(state: GameView, { fromId, toId, offer, request }: Deal): GameView {
  const fees = (side: TradeSide): Money =>
    side.propertyIds.reduce((sum, id) => sum + (getProperty(state, id).mortgaged ? transferFee(state, id) : 0), 0);
  const net = offer.cash - request.cash;
  const owners = Object.fromEntries([...offer.propertyIds.map((id) => [id, toId]), ...request.propertyIds.map((id) => [id, fromId])]) as Record<PropertyId, PlayerId>;
  const view = imagine(state, { cash: { [fromId]: -net - fees(request), [toId]: net - fees(offer) }, owners });
  if (offer.cardIds.length + request.cardIds.length === 0) return view;
  const moveCards = (id: PlayerId, out: TradeSide, into: TradeSide): void => {
    const player = view.players[id]!;
    view.players[id] = { ...player, heldCards: [...player.heldCards.filter((card) => !out.cardIds.includes(card)), ...into.cardIds] };
  };
  moveCards(fromId, offer, request);
  moveCards(toId, request, offer);
  return view;
}
