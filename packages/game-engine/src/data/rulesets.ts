import type { EconomyConfig, Ruleset, RulesetId } from '@rota/shared';

/** Todos os parâmetros econômicos que não pertencem a um título ou carta específicos. */
const baseEconomy: EconomyConfig = {
  startingCash: 1_500_000,
  bankReserve: 40_000_000,
  salary: 100_000,
  bail: 50_000,
  taxAmount: 120_000,
  bonusAmount: 80_000,
  mortgagePercent: 50,
  redeemInterestPercent: 20,
  mortgageTransferFeePercent: 10,
  buildingSalePercent: 50,
  monopolyRentMultiplier: 2,
  companyMultipliers: [1, 2, 3, 5, 7, 10],
  houseStock: 48,
  hotelStock: 12,
  maxJailAttempts: 3,
  doublesToJail: 3,
  decisionMs: 90_000,
  auction: {
    openingBid: 10_000,
    minIncrement: 10_000,
    initialMs: 20_000,
    extendMs: 10_000,
    fullExtendBids: 10,
    lateExtendMs: 5_000,
  },
};

export const RULESETS: Record<RulesetId, Ruleset> = {
  tradicional: {
    id: 'tradicional',
    name: 'Tradicional',
    description: 'Se ninguém comprar, o terreno continua livre para a próxima visita.',
    auctionOnDecline: false,
    economy: baseEconomy,
  },
  leilao: {
    id: 'leilao',
    name: 'Com leilão',
    description: 'Quem recusa a compra manda o título para leilão aberto entre todos.',
    auctionOnDecline: true,
    economy: baseEconomy,
  },
};
