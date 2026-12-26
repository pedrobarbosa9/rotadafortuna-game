import type { GameEvent, GameState, LandTitle, Party, PlayerId, PropertyId, TableRules, Trade, TradeSide } from '@rota/shared';
import { BOARD } from '../src/data/board';
import { CARDS } from '../src/data/cards';
import { COMPANIES, GROUPS, LANDS, TITLES } from '../src/data/titles';

/**
 * Juiz independente. Lê só os eventos de uma partida e refaz tudo a partir do texto de
 * docs/RULEBOOK.md: quem podia agir, quanto devia pagar, para onde ia o peão. De propósito, não
 * usa nenhuma função de regra do mecanismo, só as tabelas de preços, casas e cartas. Os números
 * abaixo foram copiados do livro, e os que cada mesa escolhe chegam como o anfitrião os mandou, sem passar por
 * `createRuleset`. Se o código e o livro se separarem, é aqui que aparece.
 */
const BOOK = {
  tax: 120_000,
  bonus: 80_000,
  jail: 10,
  companyMultipliers: [0, 1, 2, 3, 5, 7, 10],
  houses: 48,
  hotels: 12,
  openingBid: 10_000,
  minIncrement: 10_000,
};

interface Seat {
  cash: number;
  position: number;
  active: boolean;
  jailed: boolean;
  attempts: number;
  cards: string[];
}
interface Deed {
  owner: PlayerId | null;
  level: number;
  mortgaged: boolean;
}
interface Owed {
  from: PlayerId;
  to: Party;
  amount: number;
  reason: string;
}
export type Deadline = 'TURN' | 'AUCTION' | 'GAME';
type Expected = Partial<Record<string, unknown>> & { type: GameEvent['type'] };

const titleOf = (id: PropertyId) => TITLES.find((title) => title.id === id)!;
const groupOf = (land: LandTitle): LandTitle[] => LANDS.filter((item) => item.groupId === land.groupId);
const mortgageOf = (id: PropertyId): number => titleOf(id).price * 0.5;
const redeemOf = (id: PropertyId): number => mortgageOf(id) * 1.2;
const feeOf = (id: PropertyId): number => mortgageOf(id) * 0.1;

export class Referee {
  private readonly seats = new Map<PlayerId, Seat>();
  private readonly deeds = new Map<PropertyId, Deed>(
    TITLES.map((title) => [title.id, { owner: null, level: 0, mortgaged: false }]),
  );
  private order: PlayerId[] = [];
  private houses = BOOK.houses;
  private hotels = BOOK.hotels;
  private current: PlayerId | null = null;
  private dice = 0;
  private doubles = 0;
  /** Ainda precisa lançar os dados neste turno (início ou dupla). */
  private mustRoll = false;
  private mustLeave = false;
  private offer: PropertyId | null = null;
  /** Terreno próprio em que a pessoa da vez acabou de parar e em que ainda não construiu. */
  private visit: PropertyId | null = null;
  private auction: { id: PropertyId; best: { by: PlayerId; amount: number } | null; out: Set<PlayerId> } | null = null;
  /** O que impostos, cartas e fianças deixaram na Praça Livre. */
  private prize = 0;
  /** A festa: onde está e quantos turnos ainda dura, contando este. */
  private festival: { groupId: string; left: number } | null = null;
  /** O patrimônio de cada um logo depois do sorteio, antes da diferença em dinheiro. */
  private dealt = new Map<PlayerId, number>();
  private owed: Owed[] = [];
  private isPending = false;
  /** O que o livro manda acontecer já, nesta ordem. */
  private next: Expected[] = [];
  private finished = false;
  /** Quem concordou com a proposta aberta de encerrar. */
  private inFavor: Set<PlayerId> | null = null;
  private refusedAt: number | null = null;
  private reachedGoal: PlayerId | null = null;
  /** Prazo que acabou nesta transição. Os eventos não dizem; sem ele, uma disputa aberta não pode terminar. */
  private expired: Deadline | null = null;
  /** Quem perdeu o prazo nesta transição: daqui até o fim dela, nada pode ser gasto por vontade. */
  private forced: PlayerId | null = null;
  private turns = 0;
  private turnsBefore = 0;
  /** Situações raras que apareceram, para o teste saber se passou por elas. */
  readonly rarities: string[] = [];

  /** `goal` é a meta de patrimônio, em dinheiro. */
  constructor(
    private readonly rules: TableRules,
    private goal: number | null = null,
  ) {}

  /** Começa de uma mesa montada pelo teste, no início de um turno. Copia a situação, sem consultar regra nenhuma. */
  static at(state: GameState, rules: TableRules): Referee {
    const judge = new Referee(rules, state.worthGoal);
    judge.order = [...state.order];
    for (const id of state.order) {
      const { cash, position, status, jailed, jailAttempts, heldCards } = state.players[id]!;
      judge.seats.set(id, { cash, position, active: status === 'ACTIVE', jailed, attempts: jailAttempts, cards: [...heldCards] });
    }
    for (const [id, { ownerId, level, mortgaged }] of Object.entries(state.properties)) {
      judge.deeds.set(id, { owner: ownerId, level, mortgaged });
    }
    judge.houses = state.bank.houses;
    judge.hotels = state.bank.hotels;
    judge.prize = state.bank.squarePrize;
    judge.festival = state.festival && { groupId: state.festival.groupId, left: state.festival.turnsLeft };
    judge.current = state.currentPlayerId;
    judge.mustRoll = true;
    return judge;
  }

  /** O relógio do servidor venceu um prazo. Os próximos eventos são a consequência. */
  expire(deadline: Deadline): void {
    this.expired = deadline;
    if (deadline === 'GAME') this.stopTheTable('tempo acabou');
  }

  /** Seção 14: a partida para na hora. Só as dívidas abertas ainda são resolvidas, sem nada por vontade de ninguém. */
  private stopTheTable(why: string): void {
    if (this.isPending) this.rarities.push(`${why} com dívida maior que o saldo`);
    if (this.auction) this.rarities.push(`${why} durante um leilão`);
    this.forced = this.acting;
    Object.assign(this, { offer: null, auction: null });
    if (this.owed.length === 0) this.next.push({ type: 'GAME_OVER' });
  }

  /** Seção 14: dinheiro, títulos pelo preço (menos o resgate, se hipotecados) e construções pela metade. */
  private worth(id: PlayerId): number {
    return this.titles(id).reduce(
      (sum, title) => sum + titleOf(title).price - (this.deed(title).mortgaged ? redeemOf(title) : 0),
      this.seat(id).cash + this.salePrice(id),
    );
  }

  private get isAgreed(): boolean {
    return this.inFavor !== null && this.order.every((id) => !this.seat(id).active || this.inFavor!.has(id));
  }

  private get acting(): PlayerId | null {
    if (this.auction || this.finished) return null;
    return this.isPending ? this.owed[0]!.from : this.current;
  }

  private get floor(): number {
    const best = this.auction!.best;
    return best ? best.amount + BOOK.minIncrement : BOOK.openingBid;
  }

  /** Seção 10: quem ainda pode cobrir o maior lance. */
  private rivals(): PlayerId[] {
    const { best, out } = this.auction!;
    return this.order.filter(
      (id) => this.seat(id).active && !out.has(id) && best?.by !== id && this.seat(id).cash >= this.floor,
    );
  }

  private assertAuctionMayEnd(event: GameEvent & { isEarly?: boolean }): void {
    if (!this.auction) this.fail(event, 'não havia leilão');
    if (this.expired === 'AUCTION' && event.isEarly !== false) this.fail(event, 'o relógio venceu, e o leilão disse que acabou antes');
    if (this.expired !== 'AUCTION' && this.rivals().length > 0) this.fail(event, 'leilão acabou com gente disputando');
    if (this.expired !== 'AUCTION' && this.auction.out.size + 1 < this.order.filter((id) => this.seat(id).active).length) {
      this.rarities.push('leilão acabou porque faltou saldo aos demais');
    }
  }

  private assertChoseIt(event: GameEvent): void {
    if (this.forced) this.fail(event, 'o jogo gastou em nome de quem perdeu o prazo');
  }

  private fail(event: GameEvent, why: string): never {
    throw new Error(`Evento ${event.seq} (${event.type}): ${why}`);
  }

  private seat(id: PlayerId): Seat {
    return this.seats.get(id)!;
  }

  private deed(id: PropertyId): Deed {
    return this.deeds.get(id)!;
  }

  private titles(owner: PlayerId): PropertyId[] {
    return TITLES.filter((title) => this.deed(title.id).owner === owner).map((title) => title.id);
  }

  private hasWholeGroup(land: LandTitle, owner: PlayerId): boolean {
    return groupOf(land).every((item) => this.deed(item.id).owner === owner);
  }

  private hasBuildings(id: PropertyId): boolean {
    const title = titleOf(id);
    if (title.kind !== 'LAND') return false;
    // Onde se constrói sem o grupo, uma casa só prende o terreno em que está.
    return (this.rules.buildRule === 'FULL_GROUP' ? groupOf(title) : [title]).some((land) => this.deed(land.id).level > 0);
  }

  private expectMoney(from: Party, to: Party, amount: number, reason: string): void {
    if (amount > 0) this.next.push({ type: 'MONEY', from, to, amount, reason });
  }

  private opponents(id: PlayerId): PlayerId[] {
    const at = this.order.indexOf(id);
    return [...this.order.slice(at + 1), ...this.order.slice(0, at)].filter((other) => this.seat(other).active);
  }

  /** Seção 5: aluguel de terrenos e empresas. */
  private rent(id: PropertyId): number {
    const title = titleOf(id);
    const { owner, level } = this.deed(id);
    if (title.kind === 'COMPANY') {
      const count = COMPANIES.filter((item) => this.deed(item.id).owner === owner && !this.deed(item.id).mortgaged).length;
      return this.dice * title.feePerPoint * BOOK.companyMultipliers[count]!;
    }
    const isComplete = this.hasWholeGroup(title, owner!) && groupOf(title).every((land) => !this.deed(land.id).mortgaged);
    const party = this.festival?.groupId === title.groupId ? 2 : 1;
    if (level === 5) return Math.floor((title.rents[5] * this.rules.hotelRentPercent) / 100) * party;
    return title.rents[level]! * (level === 0 && isComplete && this.rules.doublesFullGroupRent ? 2 : 1) * party;
  }

  /** Seção 3: o que cada casa faz. */
  private land(event: GameEvent, playerId: PlayerId): void {
    const space = BOARD[this.seat(playerId).position]!;
    if (space.kind === 'TAX') this.owed.push({ from: playerId, to: 'BANK', amount: BOOK.tax, reason: 'TAX' });
    if (space.kind === 'BONUS') this.expectMoney('BANK', playerId, BOOK.bonus, 'BONUS');
    if (space.kind === 'EVENT') this.next.push({ type: 'CARD_DRAWN', playerId });
    if (space.kind === 'GO_TO_JAIL') this.goToJail(playerId, 'SPACE');
    if (space.kind === 'FREE') {
      this.expectMoney('BANK', playerId, this.prize, 'SQUARE_PRIZE');
      this.prize = 0;
    }
    if (space.kind !== 'LAND' && space.kind !== 'COMPANY') return;
    const { owner, mortgaged } = this.deed(space.propertyId);
    if (owner === null) this.offer = space.propertyId;
    else if (owner === playerId && space.kind === 'LAND') this.visit = space.propertyId;
    else if (owner !== playerId && mortgaged) this.next.push({ type: 'RENT_SKIPPED', playerId, ownerId: owner });
    else if (owner !== playerId) {
      if (!this.seat(owner).active) this.fail(event, 'título de alguém fora da partida');
      this.owed.push({ from: playerId, to: owner, amount: this.rent(space.propertyId), reason: 'RENT' });
    }
  }

  private goToJail(playerId: PlayerId, reason: string): void {
    this.next.push({ type: 'PLAYER_MOVED', playerId, to: BOOK.jail, mode: 'DIRECT' }, { type: 'JAILED', playerId, reason });
  }

  /** Seção 6: cartas. */
  private draw(event: GameEvent & { type: 'CARD_DRAWN' }): void {
    const { playerId, cardId } = event;
    const card = CARDS.find((item) => item.id === cardId)!;
    if ([...this.seats.values()].some((seat) => seat.cards.includes(cardId))) this.fail(event, 'carta já estava guardada');
    const space = BOARD[this.seat(playerId).position]!;
    if (space.kind !== 'EVENT' || space.deck !== card.deck) this.fail(event, 'carta do baralho errado');
    const { effect } = card;
    const pay = (from: PlayerId, to: Party, amount: number): void => {
      if (amount > 0) this.owed.push({ from, to, amount, reason: 'CARD' });
    };
    const { position } = this.seat(playerId);
    switch (effect.type) {
      case 'RECEIVE':
        return this.expectMoney('BANK', playerId, effect.amount, 'CARD');
      case 'PAY':
        return pay(playerId, 'BANK', effect.amount);
      case 'COLLECT_FROM_EACH':
        return this.opponents(playerId).forEach((other) => pay(other, playerId, effect.amount));
      case 'PAY_EACH':
        return this.opponents(playerId).forEach((other) => pay(playerId, other, effect.amount));
      case 'REPAIRS': {
        const levels = this.titles(playerId).map((id) => this.deed(id).level);
        const houses = levels.reduce((sum, level) => sum + (level < 5 ? level : 0), 0);
        const hotels = levels.filter((level) => level === 5).length;
        return pay(playerId, 'BANK', houses * effect.perHouse + hotels * effect.perHotel);
      }
      case 'ADVANCE_TO':
        this.next.push({ type: 'PLAYER_MOVED', playerId, to: effect.position, mode: 'FORWARD' });
        return;
      case 'ADVANCE_TO_NEAREST_COMPANY': {
        let to = position;
        do to = (to + 1) % 40;
        while (BOARD[to]!.kind !== 'COMPANY');
        this.next.push({ type: 'PLAYER_MOVED', playerId, to, mode: 'FORWARD' });
        return;
      }
      case 'MOVE_BACK':
        this.next.push({ type: 'PLAYER_MOVED', playerId, to: (position + 40 - effect.steps) % 40, mode: 'BACKWARD' });
        return;
      case 'GO_TO_JAIL':
        return this.goToJail(playerId, 'CARD');
      case 'JAIL_PASS':
        this.seat(playerId).cards.push(cardId);
    }
  }

  /** Só quem deve agir pode levantar dinheiro: o devedor, ou quem está na vez. */
  private assertMayRaise(event: GameEvent, playerId: PlayerId): void {
    const acting = this.isPending ? this.owed[0]!.from : this.current;
    if (playerId !== acting) this.fail(event, 'levantou dinheiro fora da vez');
    if (this.auction) this.fail(event, 'gestão durante leilão');
  }

  private assertMayInvest(event: GameEvent, playerId: PlayerId): void {
    if (playerId !== this.current) this.fail(event, 'investiu fora da vez');
    if (this.offer || this.isPending || this.auction) this.fail(event, 'investiu com decisão pendente');
  }

  private moveBuildings(event: GameEvent, id: PropertyId, level: number): void {
    const deed = this.deed(id);
    const houses = (value: number): number => (value < 5 ? value : 0);
    this.houses += houses(deed.level) - houses(level);
    this.hotels += (deed.level === 5 ? 1 : 0) - (level === 5 ? 1 : 0);
    deed.level = level;
    if (this.houses < 0 || this.hotels < 0) this.fail(event, 'construções além do estoque');
  }

  /** Seção 8: quantas vezes se construiu ali. O hotel é a construção seguinte à última casa. */
  private built(id: PropertyId): number {
    const { level } = this.deed(id);
    return level === 5 ? this.rules.housesPerHotel + 1 : level;
  }

  private levels(land: LandTitle): number[] {
    return groupOf(land).map((item) => this.built(item.id));
  }

  private salePrice(owner: PlayerId, groupId?: string): number {
    return LANDS.filter((land) => this.deed(land.id).owner === owner && (!groupId || land.groupId === groupId)).reduce(
      (sum, land) => sum + this.built(land.id) * land.buildCost * 0.5,
      0,
    );
  }

  private checkSide(event: GameEvent, owner: PlayerId, side: TradeSide): void {
    if (!this.seat(owner).active) this.fail(event, 'negociação com quem saiu');
    if (side.cash > this.seat(owner).cash) this.fail(event, 'negociou dinheiro que não tem');
    for (const id of side.propertyIds) {
      if (this.deed(id).owner !== owner) this.fail(event, `${id} não é de quem oferece`);
      if (this.hasBuildings(id)) this.fail(event, `${id} tem construções no grupo`);
    }
    for (const id of side.cardIds) if (!this.seat(owner).cards.includes(id)) this.fail(event, 'carta que não tem');
  }

  /** Seção 11. */
  private trade(event: GameEvent, trade: Trade): void {
    const { fromId, toId, offer, request } = trade;
    if (this.auction) this.fail(event, 'negociação durante leilão');
    this.checkSide(event, fromId, offer);
    this.checkSide(event, toId, request);
    const worth = (side: TradeSide): number => side.cash + side.propertyIds.length + side.cardIds.length;
    if (worth(offer) === 0 || worth(request) === 0) this.fail(event, 'doação');
    if (offer.propertyIds.length + offer.cardIds.length + request.propertyIds.length + request.cardIds.length === 0) {
      this.fail(event, 'só dinheiro');
    }
  }

  private executeTrade(event: GameEvent, trade: Trade): void {
    this.trade(event, trade);
    const { fromId, toId, offer, request } = trade;
    const net = offer.cash - request.cash;
    if (net > 0) this.expectMoney(fromId, toId, net, 'TRADE');
    if (net < 0) this.expectMoney(toId, fromId, -net, 'TRADE');
    const fees = (side: TradeSide): number =>
      side.propertyIds.filter((id) => this.deed(id).mortgaged).reduce((sum, id) => sum + feeOf(id), 0);
    this.expectMoney(fromId, 'BANK', fees(request), 'TRANSFER_FEE');
    this.expectMoney(toId, 'BANK', fees(offer), 'TRANSFER_FEE');
    for (const id of offer.propertyIds) this.deed(id).owner = toId;
    for (const id of request.propertyIds) this.deed(id).owner = fromId;
    const [from, to] = [this.seat(fromId), this.seat(toId)];
    from.cards = [...from.cards.filter((id) => !offer.cardIds.includes(id)), ...request.cardIds];
    to.cards = [...to.cards.filter((id) => !request.cardIds.includes(id)), ...offer.cardIds];
  }

  /** Seções 12 e 13. */
  private eliminate(event: GameEvent & { type: 'PLAYER_ELIMINATED' }): void {
    const { playerId, creditorId, status } = event;
    const seat = this.seat(playerId);
    const debt = this.owed.find((item) => item.from === playerId);
    const owned = this.titles(playerId);
    const buildings = this.salePrice(playerId);
    if (status === 'BANKRUPT' && playerId !== this.current) this.rarities.push('faliu fora da vez');
    if (status === 'BANKRUPT') {
      if (!this.isPending || this.owed[0]!.from !== playerId) this.fail(event, 'falência sem dívida pendente');
      const reach = seat.cash + buildings + owned.filter((id) => !this.deed(id).mortgaged).reduce((sum, id) => sum + mortgageOf(id), 0);
      if (reach >= this.owed[0]!.amount) this.fail(event, 'falência de quem ainda podia pagar');
    }
    if (creditorId !== (debt?.to ?? 'BANK')) this.fail(event, 'credor errado');
    if (event.cash !== seat.cash || event.buildingsValue !== buildings) this.fail(event, 'patrimônio informado não confere');
    if ([...event.propertyIds].sort().join() !== [...owned].sort().join()) this.fail(event, 'títulos informados não conferem');
    for (const id of owned) {
      this.moveBuildings(event, id, 0);
      const deed = this.deed(id);
      if (creditorId === 'BANK') Object.assign(deed, { owner: null, mortgaged: false });
      else deed.owner = creditorId;
    }
    if (creditorId === 'BANK') this.expectMoney(playerId, 'BANK', seat.cash, 'BANKRUPTCY');
    else {
      this.seat(creditorId).cards.push(...seat.cards);
      this.expectMoney('BANK', playerId, buildings, 'BUILDING_SALE');
      this.expectMoney(playerId, creditorId, seat.cash + buildings, 'BANKRUPTCY');
    }
    Object.assign(seat, { active: false, jailed: false, attempts: 0, cards: [] });
    if (this.owed[0] && (this.owed[0].from === playerId || this.owed[0].to === playerId)) this.isPending = false;
    this.owed = this.owed.filter((item) => item.from !== playerId && item.to !== playerId);
    if (this.current === playerId) {
      this.offer = null;
      this.mustRoll = false;
      this.mustLeave = true;
    }
    if (this.auction?.best?.by === playerId) this.auction.best = null;
  }

  private money(event: GameEvent & { type: 'MONEY' }, wasExpected: boolean): void {
    const { from, to, amount, reason } = event;
    if (!wasExpected) {
      const debt = this.owed[0];
      if (reason === 'BAIL' && !debt) this.demandBail(event, from as PlayerId);
      const due = this.owed[0];
      if (!due || due.from !== from || due.to !== to || due.amount !== amount || due.reason !== reason) {
        this.fail(event, `pagamento sem causa: ${JSON.stringify({ from, to, amount, reason, due })}`);
      }
      this.owed.shift();
      this.isPending = false;
      if (this.rules.squarePrize && to === 'BANK') this.prize += amount;
      if (reason === 'BAIL') this.next.push({ type: 'RELEASED', playerId: from, method: 'BAIL' });
    }
    if (from !== 'BANK') {
      this.seat(from).cash -= amount;
      if (this.seat(from).cash < 0) this.fail(event, 'saldo negativo');
    }
    if (to !== 'BANK') this.seat(to).cash += amount;
  }

  private demandBail(event: GameEvent, playerId: PlayerId): void {
    if (playerId !== this.current || !this.seat(playerId).jailed || !this.mustRoll) this.fail(event, 'fiança indevida');
    this.owed.push({ from: playerId, to: 'BANK', amount: this.rules.bail, reason: 'BAIL' });
  }

  /** Confere um evento e aplica seus efeitos. Lança erro na primeira divergência. */
  read(event: GameEvent): void {
    if (this.finished) this.fail(event, 'evento depois do fim');
    const expected = this.next.shift();
    if (expected) {
      const actual = event as unknown as Record<string, unknown>;
      const wrong = Object.entries(expected).filter(([key, value]) => actual[key] !== value);
      if (wrong.length > 0) this.fail(event, `o livro manda ${JSON.stringify(expected)}, veio ${JSON.stringify(event)}`);
    } else if (this.owed.length > 0 && !this.isPending) {
      // Cobrança é automática: com saldo paga já, sem saldo o jogo para.
      const { from, amount } = this.owed[0]!;
      const canPay = this.seat(from).cash >= amount;
      const isSettling = canPay ? event.type === 'MONEY' : event.type === 'DEBT_PENDING';
      const isClosing = event.type === 'GAME_OVER' || event.type === 'PLAYER_ELIMINATED' || event.type === 'TRADE_CLOSED';
      if (!isSettling && !isClosing) this.fail(event, 'cobrança não foi resolvida na hora');
    }

    switch (event.type) {
      case 'GAME_STARTED':
        this.order = event.order;
        if (event.startingCash !== this.rules.startingCash) this.fail(event, 'saldo inicial');
        for (const id of event.order) {
          this.seats.set(id, { cash: this.rules.startingCash, position: 0, active: true, jailed: false, attempts: 0, cards: [] });
        }
        return;

      // Seção 15: os títulos do começo, com a diferença de preço em dinheiro. Um grupo inteiro nunca sai de um sorteio.
      case 'TITLES_DEALT': {
        const { playerId, propertyIds } = event;
        if (this.dealt.size !== this.order.indexOf(playerId)) this.fail(event, 'sorteio fora da ordem');
        if (propertyIds.length !== this.rules.startingTitles) this.fail(event, 'número de títulos do começo');
        for (const id of propertyIds) {
          if (this.deed(id).owner) this.fail(event, `${id} já tinha dono`);
          this.deed(id).owner = playerId;
          const title = titleOf(id);
          if (title.kind === 'LAND' && this.hasWholeGroup(title, playerId)) this.fail(event, 'começou com um grupo completo');
        }
        this.dealt.set(playerId, this.worth(playerId));
        if (this.dealt.size < this.order.length) return;
        const most = Math.max(...this.dealt.values());
        for (const id of this.order) this.expectMoney('BANK', id, most - this.dealt.get(id)!, 'DEAL_BALANCE');
        if (this.goal !== null) this.goal += most - this.rules.startingCash;
        return;
      }

      case 'FESTIVAL_STARTED':
        if (!expected) this.fail(event, 'festa fora de hora');
        if (event.groupId === this.festival?.groupId || !GROUPS.some(({ id }) => id === event.groupId)) {
          this.fail(event, 'festa no mesmo grupo, ou em um que não existe');
        }
        this.festival = { groupId: event.groupId, left: event.turns };
        return;

      case 'TURN_STARTED': {
        if (!this.current && this.dealt.size !== (this.rules.startingTitles > 0 ? this.order.length : 0)) {
          this.fail(event, 'alguém ficou sem os títulos do começo');
        }
        if (this.owed.length > 0 || this.offer || this.auction) this.fail(event, 'turno passou com algo pendente');
        if (this.current && this.mustRoll) this.fail(event, 'turno passou devendo uma jogada');
        const following = this.current ? this.opponents(this.current)[0] : this.order[0];
        if (event.playerId !== following) this.fail(event, `a vez era de ${following}`);
        Object.assign(this, { current: event.playerId, mustRoll: true, mustLeave: false, doubles: 0, dice: 0, visit: null });
        this.turns += 1;
        // Seção 15: a festa dura duas rodadas e então muda de grupo.
        if (this.rules.festival) {
          if (this.festival && this.festival.left > 1) this.festival.left -= 1;
          else this.next.push({ type: 'FESTIVAL_STARTED', turns: 2 * [...this.seats.values()].filter(({ active }) => active).length });
        }
        // Seção 14: começar a vez na meta é vencer, e ninguém joga mais nada.
        if (this.goal !== null && this.worth(event.playerId) >= this.goal) {
          this.reachedGoal = event.playerId;
          this.next.push({ type: 'GAME_OVER' });
        }
        return;
      }

      case 'TURN_TIMED_OUT':
        if (this.expired !== 'TURN') this.fail(event, 'concluiu o turno antes do prazo');
        if (event.playerId !== this.acting) this.fail(event, `quem decidia era ${this.acting}`);
        this.forced = event.playerId;
        return;

      case 'DICE_ROLLED': {
        const { playerId, dice } = event;
        const seat = this.seat(playerId);
        if (playerId !== this.current || !this.mustRoll || this.mustLeave) this.fail(event, 'lançou sem poder');
        if (this.offer || this.owed.length > 0 || this.auction) this.fail(event, 'lançou com a casa por resolver');
        if (dice.some((face) => !Number.isInteger(face) || face < 1 || face > 6)) this.fail(event, 'dado impossível');
        this.dice = dice[0] + dice[1];
        const isDouble = dice[0] === dice[1];
        const forward: Expected = { type: 'PLAYER_MOVED', playerId, to: (seat.position + this.dice) % 40, mode: 'FORWARD' };
        this.mustRoll = false;
        this.visit = null;
        if (seat.jailed) {
          if (event.purpose !== 'JAIL' || seat.attempts >= 3) this.fail(event, 'tentativa além da terceira');
          if (isDouble) this.next.push({ type: 'RELEASED', playerId, method: 'DOUBLES' }, forward);
          else this.next.push({ type: 'JAIL_ROLL_FAILED', playerId, attempts: seat.attempts + 1 });
          return;
        }
        if (event.purpose !== 'MOVE') this.fail(event, 'tentativa de quem está solto');
        this.doubles = isDouble ? this.doubles + 1 : 0;
        if (this.doubles === 3) return this.goToJail(playerId, 'DOUBLES');
        this.mustRoll = isDouble;
        this.next.push(forward);
        return;
      }

      case 'PLAYER_MOVED': {
        const { playerId, from, to, mode } = event;
        if (!expected) this.fail(event, 'peão andou sem motivo');
        if (this.seat(playerId).position !== from) this.fail(event, 'saiu de onde não estava');
        this.seat(playerId).position = to;
        if (mode === 'DIRECT') return;
        // Completou a volta: no sentido do percurso, terminou em um número menor ou igual.
        if (mode === 'FORWARD' && to <= from) this.expectMoney('BANK', playerId, this.rules.salary, 'SALARY');
        return this.land(event, playerId);
      }

      case 'JAILED':
        if (!expected) this.fail(event, 'detido sem motivo');
        Object.assign(this.seat(event.playerId), { jailed: true, attempts: 0 });
        this.mustRoll = false;
        this.mustLeave = true;
        return;

      case 'JAIL_ROLL_FAILED':
        this.seat(event.playerId).attempts = event.attempts;
        return;

      case 'RELEASED': {
        const seat = this.seat(event.playerId);
        if (!seat.jailed) this.fail(event, 'soltou quem não estava detido');
        if (event.method === 'CARD') {
          if (event.playerId !== this.current || !this.mustRoll) this.fail(event, 'carta fora de hora');
          if (!seat.cards.shift()) this.fail(event, 'não tinha carta');
        } else if (!expected) this.fail(event, 'soltura sem motivo');
        Object.assign(seat, { jailed: false, attempts: 0 });
        return;
      }

      case 'MONEY':
        return this.money(event, expected !== undefined);

      case 'DEBT_PENDING': {
        if (!this.owed[0] && event.debt.reason === 'BAIL') {
          this.demandBail(event, event.debt.debtorId);
          if (this.seat(event.debt.debtorId).attempts < 3) this.fail(event, 'fiança voluntária não pode virar dívida');
          this.rarities.push('fiança obrigatória sem saldo');
        }
        const due = this.owed[0];
        if (!due || due.from !== event.debt.debtorId || due.amount !== event.debt.amount || due.to !== event.debt.creditorId) {
          this.fail(event, 'dívida que o livro não prevê');
        }
        if (this.seat(due.from).cash >= due.amount) this.fail(event, 'dívida de quem tinha saldo');
        this.isPending = true;
        return;
      }

      case 'RENT_SKIPPED':
        if (!expected) this.fail(event, 'isenção sem motivo');
        return;

      case 'CARD_DRAWN':
        if (!expected) this.fail(event, 'carta sem motivo');
        return this.draw(event);

      case 'PROPERTY_BOUGHT': {
        const { price } = titleOf(event.propertyId);
        this.assertChoseIt(event);
        if (event.playerId !== this.current || this.offer !== event.propertyId) this.fail(event, 'compra indevida');
        if (event.price !== price) this.fail(event, 'preço adulterado');
        this.offer = null;
        this.deed(event.propertyId).owner = event.playerId;
        return this.expectMoney(event.playerId, 'BANK', price, 'PURCHASE');
      }

      case 'PURCHASE_DECLINED':
        if (event.playerId !== this.current || this.offer !== event.propertyId) this.fail(event, 'recusa indevida');
        this.offer = null;
        if (this.rules.auctionOnDecline) this.next.push({ type: 'AUCTION_STARTED', propertyId: event.propertyId });
        return;

      case 'AUCTION_STARTED':
        if (!expected) this.fail(event, 'leilão sem motivo');
        this.auction = { id: event.propertyId, best: null, out: new Set() };
        return;

      case 'BID_PLACED': {
        const { playerId, amount } = event;
        const { auction } = this;
        if (!auction || auction.out.has(playerId) || !this.seat(playerId).active) this.fail(event, 'lance de quem não participa');
        if (amount < this.floor || amount > this.seat(playerId).cash || auction.best?.by === playerId) this.fail(event, 'lance inválido');
        auction.best = { by: playerId, amount };
        return;
      }

      case 'BID_PASSED':
        if (!this.auction || this.auction.best?.by === event.playerId) this.fail(event, 'saída indevida');
        this.auction.out.add(event.playerId);
        return;

      case 'AUCTION_WON': {
        const best = this.auction?.best;
        this.assertAuctionMayEnd(event);
        if (!best || best.by !== event.playerId || best.amount !== event.amount) this.fail(event, 'vencedor errado');
        this.deed(event.propertyId).owner = event.playerId;
        this.auction = null;
        return this.expectMoney(event.playerId, 'BANK', event.amount, 'AUCTION');
      }

      case 'AUCTION_UNSOLD':
        if (this.auction?.best) this.fail(event, 'havia lance');
        this.assertAuctionMayEnd(event);
        this.auction = null;
        return;

      case 'BUILT': {
        const { playerId, propertyId, level } = event;
        this.assertChoseIt(event);
        this.assertMayInvest(event, playerId);
        const land = titleOf(propertyId);
        if (land.kind !== 'LAND' || this.deed(propertyId).owner !== playerId) this.fail(event, 'terreno que não é de quem construiu');
        const before = this.built(propertyId);
        if (before > this.rules.housesPerHotel) this.fail(event, 'construção além do hotel');
        const isVisit = this.rules.buildRule === 'ON_VISIT' && this.visit === propertyId;
        if (this.rules.buildRule === 'ANY_LAND' || isVisit) {
          if (this.deed(propertyId).mortgaged) this.fail(event, 'terreno com hipoteca');
          if (!this.hasWholeGroup(land, playerId)) this.rarities.push('construiu sem o grupo');
        } else {
          if (!this.hasWholeGroup(land, playerId)) this.fail(event, 'grupo incompleto');
          if (groupOf(land).some((item) => this.deed(item.id).mortgaged)) this.fail(event, 'grupo com hipoteca');
          if (before > Math.min(...this.levels(land))) this.fail(event, 'construção desigual');
        }
        if (this.visit === propertyId) this.visit = null;
        if (level !== (before === this.rules.housesPerHotel ? 5 : before + 1)) this.fail(event, 'nível errado');
        this.moveBuildings(event, propertyId, level);
        return this.expectMoney(playerId, 'BANK', land.buildCost, 'BUILD');
      }

      case 'BUILDING_SOLD': {
        const { playerId, propertyId, level } = event;
        this.assertMayRaise(event, playerId);
        const land = titleOf(propertyId) as LandTitle;
        const before = this.built(propertyId);
        if (this.deed(propertyId).owner !== playerId || before === 0 || level !== before - 1) this.fail(event, 'venda indevida');
        if (this.rules.buildRule === 'FULL_GROUP' && before < Math.max(...this.levels(land))) this.fail(event, 'venda desigual');
        this.moveBuildings(event, propertyId, level);
        return this.expectMoney('BANK', playerId, land.buildCost * 0.5, 'BUILDING_SALE');
      }

      case 'GROUP_LIQUIDATED': {
        this.assertMayRaise(event, event.playerId);
        const value = this.salePrice(event.playerId, event.groupId);
        const hasHotel = LANDS.some((land) => land.groupId === event.groupId && this.deed(land.id).level === 5);
        if (hasHotel && this.houses < this.rules.housesPerHotel) this.rarities.push('grupo com hotel vendido sem casas no banco');
        if (value !== event.amount || value === 0) this.fail(event, `grupo valia ${value}`);
        for (const land of LANDS) {
          if (land.groupId === event.groupId && this.deed(land.id).owner === event.playerId) this.moveBuildings(event, land.id, 0);
        }
        return this.expectMoney('BANK', event.playerId, value, 'BUILDING_SALE');
      }

      case 'MORTGAGED': {
        const { playerId, propertyId } = event;
        this.assertMayRaise(event, playerId);
        const deed = this.deed(propertyId);
        if (deed.owner !== playerId || deed.mortgaged || this.hasBuildings(propertyId)) this.fail(event, 'hipoteca indevida');
        deed.mortgaged = true;
        return this.expectMoney('BANK', playerId, mortgageOf(propertyId), 'MORTGAGE');
      }

      case 'REDEEMED': {
        const { playerId, propertyId } = event;
        this.assertChoseIt(event);
        this.assertMayInvest(event, playerId);
        const deed = this.deed(propertyId);
        if (deed.owner !== playerId || !deed.mortgaged) this.fail(event, 'resgate indevido');
        deed.mortgaged = false;
        return this.expectMoney(playerId, 'BANK', redeemOf(propertyId), 'REDEEM');
      }

      case 'PUT_UP_FOR_SALE':
        if (this.auction) this.fail(event, 'placa durante o leilão');
        if (this.deed(event.propertyId).owner !== event.playerId || !this.seat(event.playerId).active) this.fail(event, 'placa em título de outra pessoa');
        if (this.hasBuildings(event.propertyId)) this.fail(event, 'placa em título com construções');
        return;
      case 'TRADE_PROPOSED':
        return this.trade(event, event.trade);
      case 'TRADE_ACCEPTED':
        return this.executeTrade(event, event.trade);
      case 'TRADE_CLOSED':
        return;

      case 'END_PROPOSED': {
        if (this.inFavor) this.fail(event, 'propôs encerrar com uma proposta aberta');
        if (!this.seat(event.playerId).active) this.fail(event, 'quem saiu propôs encerrar');
        const alive = this.order.filter((id) => this.seat(id).active).length;
        if (this.refusedAt !== null && this.turns < this.refusedAt + alive) this.fail(event, 'insistiu antes de uma volta completa');
        this.inFavor = new Set([event.playerId]);
        return;
      }
      case 'END_ANSWERED': {
        if (!this.inFavor || !this.seat(event.playerId).active) this.fail(event, 'respondeu a uma proposta que não existe');
        if (event.agrees && this.inFavor!.has(event.playerId)) this.fail(event, 'concordou duas vezes');
        if (event.agrees) this.inFavor!.add(event.playerId);
        else Object.assign(this, { inFavor: null, refusedAt: this.turns });
        if (this.isAgreed) this.stopTheTable('acordo');
        return;
      }

      case 'PLAYER_ELIMINATED':
        this.inFavor?.delete(event.playerId);
        if (this.inFavor?.size === 0) this.inFavor = null;
        this.eliminate(event);
        // Só faltava essa pessoa concordar. Com uma só de pé, a partida acaba por outro motivo.
        if (this.isAgreed && !this.forced && this.order.filter((id) => this.seat(id).active).length > 1) this.stopTheTable('acordo');
        return;

      case 'GAME_OVER': {
        const alive = this.order.filter((id) => this.seat(id).active);
        const worth = (id: PlayerId): number => this.worth(id);
        const { reason, standings, winnerId } = event.result;
        if ((reason === 'TIME_UP') !== (this.expired === 'GAME')) this.fail(event, 'motivo do fim errado');
        if (reason === 'TIME_UP' && this.owed.length > 0) this.fail(event, 'o tempo acabou e ainda havia dívida');
        if (reason === 'AGREEMENT' && !this.isAgreed) this.fail(event, 'encerrou sem todos concordarem');
        if (reason === 'AGREEMENT' && this.owed.length > 0) this.fail(event, 'encerrou e ainda havia dívida');
        if ((reason === 'GOAL') !== (this.reachedGoal !== null)) this.fail(event, 'meta e motivo do fim não combinam');
        if (reason === 'LAST_STANDING' && (alive.length !== 1 || alive[0] !== winnerId)) this.fail(event, 'vencedor errado');
        if (standings.length !== this.order.length) this.fail(event, 'classificação incompleta');
        for (const { playerId, netWorth } of standings) {
          if (netWorth !== worth(playerId)) this.fail(event, `patrimônio de ${playerId} seria ${worth(playerId)}`);
        }
        if (reason === 'GOAL') {
          if (winnerId !== this.reachedGoal) this.fail(event, 'venceu quem não começou a vez na meta');
          if (alive.some((id) => worth(id) > worth(winnerId))) this.rarities.push('venceu pela meta sem ser quem mais tinha');
        } else {
          const richest = Math.max(...alive.map(worth));
          if (worth(winnerId) !== richest || !alive.includes(winnerId)) this.fail(event, 'venceu quem não tinha mais');
        }
        this.finished = true;
        this.auction = null;
      }
    }
  }

  /** Diferenças entre a conta do juiz e o estado que o mecanismo diz ter. */
  compare(state: GameState): string[] {
    const problems: string[] = [];
    const same = (what: string, mine: unknown, theirs: unknown): void => {
      if (JSON.stringify(mine) !== JSON.stringify(theirs)) {
        problems.push(`${what}: livro ${JSON.stringify(mine)}, jogo ${JSON.stringify(theirs)}`);
      }
    };
    for (const [id, seat] of this.seats) {
      const player = state.players[id]!;
      same(`${id} saldo`, seat.cash, player.cash);
      same(`${id} posição`, seat.position, player.position);
      same(`${id} detido`, [seat.jailed, seat.attempts], [player.jailed, player.jailAttempts]);
      same(`${id} ativo`, seat.active, player.status === 'ACTIVE');
      same(`${id} cartas`, [...seat.cards].sort(), [...player.heldCards].sort());
    }
    for (const [id, { owner, level, mortgaged }] of this.deeds) {
      const property = state.properties[id]!;
      same(id, [owner, level, mortgaged], [property.ownerId, property.level, property.mortgaged]);
    }
    same('festa', this.festival && [this.festival.groupId, this.festival.left], state.festival && [state.festival.groupId, state.festival.turnsLeft]);
    same('estoque', [this.houses, this.hotels], [state.bank.houses, state.bank.hotels]);
    if (state.phase !== 'GAME_OVER') same('vez', this.current, state.currentPlayerId);
    if (this.next.length > 0) problems.push(`faltou acontecer: ${JSON.stringify(this.next)}`);
    same('leilão aberto', this.auction !== null, state.auction !== null);
    if (this.auction && this.rivals().length === 0) problems.push('leilão aberto sem ninguém para disputar');
    if (this.forced && this.acting === this.forced && this.turns === this.turnsBefore) problems.push('o prazo acabou e a mesa não andou');
    Object.assign(this, { expired: null, forced: null, turnsBefore: this.turns });
    return problems;
  }
}
