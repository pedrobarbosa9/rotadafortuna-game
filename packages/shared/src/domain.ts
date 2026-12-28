import type { Money } from './money';

export type PlayerId = string;
export type PropertyId = string;
export type CardId = string;
export type GroupId = string;
export type TradeId = string;

/** Códigos gravados em partidas, salas e replays: trocar um nome aqui impediria de abri-los. O tom e o nome na tela são de `palette.ts`. */
export const PLAYER_COLORS = ['coral', 'ouro', 'esmeralda', 'violeta', 'celeste', 'rosa'] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

export const PAWNS = ['capivara', 'jangada', 'pipa', 'filtro', 'bonde', 'tucano', 'jacare', 'caju', 'violao', 'cafe', 'bola', 'coco'] as const;
export type Pawn = (typeof PAWNS)[number];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

// ---------------------------------------------------------------------------
// Dados estáticos do tabuleiro
// ---------------------------------------------------------------------------

export interface PropertyGroup {
  id: GroupId;
  name: string;
  /** Nome do motivo gráfico que acompanha a cor, para não depender só dela. */
  motif: string;
}

export interface LandTitle {
  kind: 'LAND';
  id: PropertyId;
  name: string;
  city: string;
  state: string;
  groupId: GroupId;
  price: Money;
  /** Aluguel por nível: [sem construção, 1 casa, 2 casas, 3 casas, 4 casas, hotel]. */
  rents: readonly [Money, Money, Money, Money, Money, Money];
  buildCost: Money;
}

export interface CompanyTitle {
  kind: 'COMPANY';
  id: PropertyId;
  name: string;
  sector: string;
  price: Money;
  /** Taxa cobrada por ponto dos dados antes do multiplicador por quantidade de empresas. */
  feePerPoint: Money;
}

export type Title = LandTitle | CompanyTitle;

export type DeckId = 'OPORTUNIDADE' | 'CONTRATEMPO';

interface SpaceBase {
  position: number;
  id: string;
  name: string;
}

export type BoardSpace =
  | (SpaceBase & { kind: 'START' | 'JAIL' | 'FREE' | 'GO_TO_JAIL' | 'TAX' | 'BONUS' })
  | (SpaceBase & { kind: 'LAND' | 'COMPANY'; propertyId: PropertyId })
  | (SpaceBase & { kind: 'EVENT'; deck: DeckId });

/** Efeitos são dados: o mecanismo interpreta cada tipo, a carta nunca carrega código. */
export type CardEffect =
  | { type: 'RECEIVE'; amount: Money }
  | { type: 'PAY'; amount: Money }
  | { type: 'COLLECT_FROM_EACH'; amount: Money }
  | { type: 'PAY_EACH'; amount: Money }
  | { type: 'ADVANCE_TO'; position: number }
  | { type: 'ADVANCE_TO_NEAREST_COMPANY' }
  | { type: 'MOVE_BACK'; steps: number }
  | { type: 'REPAIRS'; perHouse: Money; perHotel: Money }
  | { type: 'GO_TO_JAIL' }
  | { type: 'JAIL_PASS' };

export interface EventCard {
  id: CardId;
  deck: DeckId;
  name: string;
  text: string;
  effect: CardEffect;
  /** Cartas guardáveis ficam com o jogador até serem usadas ou negociadas. */
  keepable: boolean;
}

// ---------------------------------------------------------------------------
// Economia e conjuntos de regras
// ---------------------------------------------------------------------------

export interface EconomyConfig {
  startingCash: Money;
  /** Reserva total do banco antes de distribuir o dinheiro inicial. */
  bankReserve: Money;
  salary: Money;
  bail: Money;
  taxAmount: Money;
  bonusAmount: Money;
  mortgagePercent: number;
  redeemInterestPercent: number;
  /** Taxa de cartório paga ao banco por quem recebe um título hipotecado em negociação. */
  mortgageTransferFeePercent: number;
  buildingSalePercent: number;
  monopolyRentMultiplier: number;
  /** Quantas casas cada terreno do grupo recebe antes do hotel. */
  housesPerHotel: number;
  /** Aluguel do hotel em relação ao da escritura. */
  hotelRentPercent: number;
  /** Multiplicador da taxa das empresas pela quantidade controlada (índice 0 = uma empresa). */
  companyMultipliers: readonly number[];
  houseStock: number;
  hotelStock: number;
  maxJailAttempts: number;
  doublesToJail: number;
  /** Modo com tempo: quanto a primeira decisão do turno pode demorar antes de o jogo concluí-lo. As outras usam o que sobrar. */
  decisionMs: number;
  auction: {
    openingBid: Money;
    minIncrement: Money;
    initialMs: number;
    /** Tempo mínimo garantido depois de cada lance. */
    extendMs: number;
    /** Quantos lances garantem `extendMs`. Os seguintes garantem só `lateExtendMs`. */
    fullExtendBids: number;
    lateExtendMs: number;
  };
}

/** De que conjunto de regras a mesa partiu. `personalizada` é qualquer combinação que não é a de um deles. */
export type PresetId = 'classica' | 'rapida' | 'maratona' | 'personalizada';

/**
 * Onde se pode construir: só no grupo completo, também no próprio terreno em que o peão acabou de parar (uma construção
 * por parada), ou em qualquer terreno próprio.
 */
export const BUILD_RULES = ['FULL_GROUP', 'ON_VISIT', 'ANY_LAND'] as const;
export type BuildRule = (typeof BUILD_RULES)[number];

export interface Ruleset {
  id: PresetId;
  name: string;
  description: string;
  auctionOnDecline: boolean;
  buildRule: BuildRule;
  /** Quantos títulos cada pessoa recebeu no sorteio do começo. */
  startingTitles: number;
  /** Se quem para na Praça Livre dá uma festa em um título seu, que cobra aluguel em dobro até alguém levar a festa para outro. */
  festival: boolean;
  economy: EconomyConfig;
}

// ---------------------------------------------------------------------------
// Estado da partida
// ---------------------------------------------------------------------------

/**
 * Fases em que a partida pode repousar aguardando uma decisão.
 * Rolagem, movimento, resolução da casa e fim de turno são transições internas
 * do mecanismo: chegam ao cliente como eventos, nunca como uma fase parada.
 */
export type Phase =
  | 'WAITING_FOR_ROLL'
  | 'JAIL_DECISION'
  | 'WAITING_FOR_PURCHASE_DECISION'
  | 'AUCTION'
  | 'DEBT_RESOLUTION'
  | 'PROPERTY_MANAGEMENT'
  | 'GAME_OVER';

export type PlayerStatus = 'ACTIVE' | 'BANKRUPT' | 'ABANDONED';

export interface PlayerStats {
  rentReceived: Money;
  rentPaid: Money;
  laps: number;
  purchases: number;
  buildings: number;
  trades: number;
  timesJailed: number;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  pawn: Pawn;
  position: number;
  cash: Money;
  status: PlayerStatus;
  jailed: boolean;
  jailAttempts: number;
  heldCards: CardId[];
  /** 1 para o primeiro eliminado, 2 para o segundo... */
  eliminationOrder: number | null;
  stats: PlayerStats;
}

export interface PropertyState {
  ownerId: PlayerId | null;
  mortgaged: boolean;
  /** 0 a 4 = quantidade de casas; 5 = hotel, mesmo onde ele vem depois de três casas. Empresas ficam sempre em 0. */
  level: number;
}

export interface BankState {
  cash: Money;
  /** Dinheiro emitido além da reserva inicial (o banco nunca quebra). */
  issued: Money;
  houses: number;
  hotels: number;
}

export interface DeckState {
  draw: CardId[];
  discard: CardId[];
}

export interface Timer {
  remainingMs: number;
  /** Instante em que começou a correr; null quando pausado. */
  runningSince: number | null;
}

export interface AuctionState {
  propertyId: PropertyId;
  highestBid: { playerId: PlayerId; amount: Money } | null;
  /** Quem não saiu. Quem não tem saldo para o próximo lance continua aqui, mas ninguém espera por essa pessoa. */
  activeBidders: PlayerId[];
  /** Lances dados até agora. */
  bids: number;
  timer: Timer;
}

export type Party = PlayerId | 'BANK';

export interface Debt {
  id: string;
  debtorId: PlayerId;
  creditorId: Party;
  amount: Money;
  reason: MoneyReason;
  propertyId?: PropertyId;
  /** Aluguel dobrado por uma festa. O valor sozinho não diz: com o grupo completo ele também dobra. */
  inFestival?: boolean;
  /** Verdadeiro quando o saldo não bastou e o devedor precisa agir. */
  awaitingDebtor: boolean;
  onPaid?: 'RELEASE_FROM_JAIL';
}

export interface TradeSide {
  cash: Money;
  propertyIds: PropertyId[];
  cardIds: CardId[];
}

export interface Trade {
  id: TradeId;
  fromId: PlayerId;
  toId: PlayerId;
  offer: TradeSide;
  request: TradeSide;
  /** Títulos que estavam hipotecados na proposta. Se isso mudar, a proposta cai. */
  mortgagedIds: PropertyId[];
}

/** Uma proposta de encerrar agora e contar a fortuna. Só vale se toda a mesa concordar. */
export interface EndProposal {
  id: string;
  /** Quem já concordou. A primeira pessoa é quem propôs. */
  votes: PlayerId[];
}

export type GameOverReason = 'LAST_STANDING' | 'TIME_UP' | 'AGREEMENT' | 'GOAL';

export interface Standing {
  playerId: PlayerId;
  place: number;
  netWorth: Money;
  cash: Money;
  lands: number;
  companies: number;
  houses: number;
  hotels: number;
}

export interface GameResult {
  winnerId: PlayerId;
  reason: GameOverReason;
  standings: Standing[];
}

/**
 * Formato do `GameState` gravado. Sobe a cada mudança, mesmo a de um campo novo com valor neutro: é o que impede
 * um servidor mais antigo de abrir a partida e devolvê-la com esse campo desatualizado. O passo a passo está em
 * docs/ARCHITECTURE.md ("Mudar o formato da partida").
 */
export const GAME_STATE_VERSION = 8;

export interface GameState {
  /** Formato em que este estado foi gravado. Ausente nas partidas de antes do campo existir. */
  schemaVersion: number;
  id: string;
  ruleset: Ruleset;
  phase: Phase;
  /** Número do turno (cada jogador que joga conta um). */
  turn: number;
  /** Ordem de jogada, incluindo eliminados. */
  order: PlayerId[];
  currentPlayerId: PlayerId;
  players: Record<PlayerId, PlayerState>;
  properties: Record<PropertyId, PropertyState>;
  /** Os títulos com a placa "Vende-se", na ordem em que ela foi posta. */
  forSale: PropertyId[];
  bank: BankState;
  /** O título em festa, que cobra aluguel em dobro. Fica nele até alguém levar a festa para outro. */
  festival: PropertyId | null;
  decks: Record<DeckId, DeckState>;
  dice: [number, number] | null;
  doublesCount: number;
  hasRolled: boolean;
  extraRoll: boolean;
  turnEnding: boolean;
  pendingPurchase: PropertyId | null;
  /** Terreno próprio em que quem joga acabou de parar e ainda pode construir. Só na mesa com a regra `ON_VISIT`. */
  openVisit: PropertyId | null;
  /** Quem joga parou na Praça Livre e ainda pode escolher onde dar a festa. */
  openFestival: boolean;
  auction: AuctionState | null;
  debts: Debt[];
  trades: Trade[];
  /** Vence quem começar a própria vez com este patrimônio. Nulo na mesa sem meta. */
  worthGoal: Money | null;
  ending: EndProposal | null;
  /** Turno em que a mesa recusou a última proposta de encerrar. Outra espera uma volta completa. */
  endRefusedTurn: number | null;
  clock: Timer | null;
  /** Prazo da decisão em curso. Só no modo com tempo, e só quando alguém precisa decidir. */
  turnTimer: Timer | null;
  /** Incrementa a cada alteração de estado. */
  version: number;
  /** Incrementa só em ações de turno; protege contra clique duplo entre fases iguais. */
  step: number;
  eventSeq: number;
  nextId: number;
  eliminations: number;
  startedAt: number;
  endedAt: number | null;
  result: GameResult | null;
}

/** O que as regras de consulta precisam. Os baralhos ficam de fora: são segredo do servidor. */
export type GameView = Omit<GameState, 'decks'>;

export interface PublicGameState extends GameView {
  decks: Record<DeckId, { draw: number; discard: number }>;
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

export type MoneyReason =
  | 'SALARY'
  | 'PURCHASE'
  | 'AUCTION'
  | 'RENT'
  | 'TAX'
  | 'BONUS'
  | 'CARD'
  | 'BAIL'
  | 'SQUARE_PRIZE'
  | 'DEAL_BALANCE'
  | 'BUILD'
  | 'BUILDING_SALE'
  | 'MORTGAGE'
  | 'REDEEM'
  | 'TRADE'
  | 'TRANSFER_FEE'
  | 'BANKRUPTCY';

export type JailReason = 'SPACE' | 'DOUBLES' | 'CARD';
export type ReleaseMethod = 'BAIL' | 'DOUBLES' | 'CARD';

export type GameEventBody =
  | { type: 'GAME_STARTED'; order: PlayerId[]; startingCash: Money }
  /** O sorteio de títulos do começo, na mesa que o escolheu. */
  | { type: 'TITLES_DEALT'; playerId: PlayerId; propertyIds: PropertyId[] }
  | { type: 'TURN_STARTED'; playerId: PlayerId; turn: number }
  /** Uma pessoa parou na Praça Livre e levou a festa para um título seu. */
  | { type: 'PARTY_STARTED'; playerId: PlayerId; propertyId: PropertyId }
  /** Só no histórico de partidas de até 27/12/2026, quando a festa sorteava um grupo. */
  | { type: 'FESTIVAL_STARTED'; groupId: GroupId; turns: number }
  /** O prazo da decisão acabou. Os eventos seguintes são o que o jogo fez para concluir o turno. */
  | { type: 'TURN_TIMED_OUT'; playerId: PlayerId }
  | {
      type: 'DICE_ROLLED';
      playerId: PlayerId;
      dice: [number, number];
      purpose: 'MOVE' | 'JAIL';
      doublesCount: number;
    }
  | {
      type: 'PLAYER_MOVED';
      playerId: PlayerId;
      from: number;
      to: number;
      mode: 'FORWARD' | 'BACKWARD' | 'DIRECT';
    }
  | {
      type: 'MONEY';
      from: Party;
      to: Party;
      amount: Money;
      reason: MoneyReason;
      propertyId?: PropertyId;
      inFestival?: boolean;
    }
  | { type: 'PROPERTY_BOUGHT'; playerId: PlayerId; propertyId: PropertyId; price: Money }
  | { type: 'PURCHASE_DECLINED'; playerId: PlayerId; propertyId: PropertyId }
  | { type: 'RENT_SKIPPED'; playerId: PlayerId; ownerId: PlayerId; propertyId: PropertyId }
  | { type: 'CARD_DRAWN'; playerId: PlayerId; cardId: CardId }
  | { type: 'JAILED'; playerId: PlayerId; reason: JailReason }
  | { type: 'JAIL_ROLL_FAILED'; playerId: PlayerId; attempts: number }
  | { type: 'RELEASED'; playerId: PlayerId; method: ReleaseMethod }
  | { type: 'BUILT'; playerId: PlayerId; propertyId: PropertyId; level: number }
  | { type: 'BUILDING_SOLD'; playerId: PlayerId; propertyId: PropertyId; level: number }
  | { type: 'GROUP_LIQUIDATED'; playerId: PlayerId; groupId: GroupId; amount: Money }
  | { type: 'MORTGAGED'; playerId: PlayerId; propertyId: PropertyId }
  | { type: 'REDEEMED'; playerId: PlayerId; propertyId: PropertyId }
  | { type: 'AUCTION_STARTED'; propertyId: PropertyId }
  | { type: 'BID_PLACED'; playerId: PlayerId; propertyId: PropertyId; amount: Money }
  | { type: 'BID_PASSED'; playerId: PlayerId; propertyId: PropertyId }
  /** `isEarly`: acabou antes do relógio, porque ninguém mais podia ou queria cobrir. Os de antes do campo não dizem. */
  | { type: 'AUCTION_WON'; playerId: PlayerId; propertyId: PropertyId; amount: Money; isEarly?: boolean }
  | { type: 'AUCTION_UNSOLD'; propertyId: PropertyId; isEarly?: boolean }
  /** O dono pôs a placa "Vende-se". Tirá-la não é notícia. */
  | { type: 'PUT_UP_FOR_SALE'; playerId: PlayerId; propertyId: PropertyId }
  | { type: 'TRADE_PROPOSED'; trade: Trade }
  | { type: 'TRADE_ACCEPTED'; trade: Trade }
  | { type: 'TRADE_CLOSED'; trade: Trade; outcome: 'DECLINED' | 'CANCELED' | 'INVALIDATED' }
  | { type: 'END_PROPOSED'; playerId: PlayerId }
  | { type: 'END_ANSWERED'; playerId: PlayerId; agrees: boolean }
  | { type: 'DEBT_PENDING'; debt: Debt }
  | {
      type: 'PLAYER_ELIMINATED';
      playerId: PlayerId;
      status: Exclude<PlayerStatus, 'ACTIVE'>;
      creditorId: Party;
      cash: Money;
      propertyIds: PropertyId[];
      buildingsValue: Money;
      cardIds: CardId[];
    }
  /** Um bot assumiu o lugar de quem sumiu, ou o devolveu a quem voltou. Não muda nada na mesa. */
  | { type: 'BOT_CONTROL'; playerId: PlayerId; isOn: boolean }
  | { type: 'GAME_OVER'; result: GameResult };

export type GameEvent = GameEventBody & { seq: number; at: number };
export type GameEventType = GameEventBody['type'];
