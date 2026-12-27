import { MAX_PLAYERS, percentOf, type EconomyConfig, type Money, type PresetId, type RoomSettings, type Ruleset, type TableRules } from '@rota/shared';

/** Um ponto de partida para as regras da mesa. O anfitrião pode mudar qualquer valor depois. */
export interface Preset {
  id: Exclude<PresetId, 'personalizada'>;
  name: string;
  description: string;
  /** A duração que combina com ele. Trocá-la não faz a mesa virar personalizada. */
  timeLimitMinutes: RoomSettings['timeLimitMinutes'];
  rules: TableRules;
}

const CLASSIC_RULES: TableRules = {
  startingCash: 1_500_000,
  salary: 100_000,
  bail: 50_000,
  decisionSeconds: 90,
  auctionOnDecline: false,
  buildRule: 'FULL_GROUP',
  squarePrize: false,
  startingTitles: 0,
  festival: false,
  auctionSeconds: 20,
  doublesFullGroupRent: true,
  housesPerHotel: 4,
  hotelRentPercent: 100,
  skipsIdle: true,
};

/** O equilíbrio de cada um foi medido: veja docs/ECONOMY.md antes de mudar um valor. */
export const PRESETS: readonly Preset[] = [
  {
    id: 'classica',
    name: 'Clássica',
    description: 'As regras do livro. Se ninguém comprar, o título continua livre para a próxima visita.',
    timeLimitMinutes: null,
    rules: CLASSIC_RULES,
  },
  {
    id: 'rapida',
    name: 'Rápida',
    description: 'Menos dinheiro, decisões mais curtas e leilão do que ninguém comprar. Para jogar em meia hora.',
    timeLimitMinutes: 30,
    rules: { ...CLASSIC_RULES, startingCash: 1_000_000, salary: 70_000, decisionSeconds: 45, auctionOnDecline: true, auctionSeconds: 15 },
  },
  {
    id: 'maratona',
    name: 'Maratona',
    description: 'Mais dinheiro e mais tempo para pensar e negociar. Para até duas horas.',
    timeLimitMinutes: 120,
    rules: { ...CLASSIC_RULES, startingCash: 2_000_000, salary: 120_000, decisionSeconds: 150 },
  },
];

const CUSTOM = { id: 'personalizada', name: 'Personalizada', description: 'Regras escolhidas pelo anfitrião, valor por valor.' } as const;

export const [CLASSIC] = PRESETS as [Preset, ...Preset[]];

export const DEFAULT_SETTINGS: RoomSettings = {
  maxPlayers: MAX_PLAYERS,
  timeLimitMinutes: CLASSIC.timeLimitMinutes,
  goalPercent: null,
  rules: CLASSIC.rules,
  botDelayMs: 1_500,
  botLevel: 'SHARP',
  allowsSpectators: false,
};

/** A meta em dinheiro. Cresce com o dinheiro inicial, para exigir o mesmo esforço em qualquer mesa. */
export const worthGoalOf = ({ goalPercent, rules }: Pick<RoomSettings, 'goalPercent' | 'rules'>): Money | null =>
  goalPercent === null ? null : percentOf(rules.startingCash, goalPercent);

/** O conjunto a que estas regras correspondem. É sempre calculado: ninguém pode dizer "Clássica" e mandar outros valores. */
export function presetOf(rules: TableRules): Preset | typeof CUSTOM {
  const keys = Object.keys(CLASSIC_RULES) as (keyof TableRules)[];
  return PRESETS.find((preset) => keys.every((key) => preset.rules[key] === rules[key])) ?? CUSTOM;
}

/** Nenhum lance pode garantir menos que isto: seria uma disputa de conexão, e não de vontade. */
const SHORTEST_EXTENSION_MS = 5_000;

/** Os parâmetros completos da partida: o que a mesa escolheu e o que é igual em todas. */
export function createRuleset(rules: TableRules): Ruleset {
  const { id, name, description } = presetOf(rules);
  const auctionMs = rules.auctionSeconds * 1_000;
  const economy: EconomyConfig = {
    startingCash: rules.startingCash,
    bankReserve: 40_000_000,
    salary: rules.salary,
    bail: rules.bail,
    taxAmount: 120_000,
    bonusAmount: 80_000,
    mortgagePercent: 50,
    redeemInterestPercent: 20,
    mortgageTransferFeePercent: 10,
    buildingSalePercent: 50,
    monopolyRentMultiplier: rules.doublesFullGroupRent ? 2 : 1,
    housesPerHotel: rules.housesPerHotel,
    hotelRentPercent: rules.hotelRentPercent,
    companyMultipliers: [1, 2, 3, 5, 7, 10],
    houseStock: 48,
    hotelStock: 12,
    maxJailAttempts: 3,
    doublesToJail: 3,
    decisionMs: rules.decisionSeconds * 1_000,
    auction: {
      openingBid: 10_000,
      minIncrement: 10_000,
      initialMs: auctionMs,
      extendMs: auctionMs / 2,
      fullExtendBids: 10,
      lateExtendMs: Math.max(SHORTEST_EXTENSION_MS, auctionMs / 4),
    },
  };
  const { auctionOnDecline, buildRule, squarePrize, startingTitles, festival } = rules;
  return { id, name, description, auctionOnDecline, buildRule, squarePrize, startingTitles, festival, economy };
}
