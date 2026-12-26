/**
 * Gera as tabelas de docs/ECONOMY.md a partir dos dados do jogo.
 * Uso: npm run docs:economy
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GOAL_PERCENT_OPTIONS, RULE_LIMITS, STARTING_TITLES_OPTIONS, TIME_LIMIT_OPTIONS, type BuildRule, type TableRules } from '@rota/shared';
import { CARDS, CLASSIC, COMPANIES, GROUPS, PRESETS, createRuleset, landsOfGroup } from '../src';

const FILE = resolve(import.meta.dirname, '../../../docs/ECONOMY.md');
const START = '<!-- tabelas:inicio (geradas por npm run docs:economy) -->';
const END = '<!-- tabelas:fim -->';

const number = new Intl.NumberFormat('pt-BR');
const money = (value: number): string => number.format(value);
const thousands = (value: number): string => number.format(value / 1_000);
const row = (...cells: (string | number)[]): string => `| ${cells.join(' | ')} |`;
const table = (header: string[], rows: string[]): string =>
  [row(...header), row(...header.map(() => '---')), ...rows].join('\n');

const { economy } = createRuleset(CLASSIC.rules);
const parameters: [string, string][] = [
  ['Reserva total do banco', money(economy.bankReserve)],
  ['Malha Fina (imposto)', money(economy.taxAmount)],
  ['Restituição (bônus)', money(economy.bonusAmount)],
  ['Hipoteca', `${economy.mortgagePercent}% do preço`],
  ['Juros do resgate', `${economy.redeemInterestPercent}% da hipoteca`],
  ['Taxa de cartório na negociação de hipotecados', `${economy.mortgageTransferFeePercent}% da hipoteca`],
  ['Venda de construções', `${economy.buildingSalePercent}% do custo`],
  ['Multiplicador de empresas (1 a 6)', economy.companyMultipliers.join(', ')],
  ['Estoque de casas e hotéis', `${economy.houseStock} e ${economy.hotelStock}`],
  ['Lance inicial e incremento', `${money(economy.auction.openingBid)} e ${money(economy.auction.minIncrement)}`],
];

const yesNo = (value: boolean): string => (value ? 'sim' : 'não');
const range = (rule: keyof typeof RULE_LIMITS, show: (value: number) => string = money): string => {
  const { min, max, step } = RULE_LIMITS[rule];
  return `${show(min)} a ${show(max)}, de ${show(step)} em ${show(step)}`;
};
const PLACES: Record<BuildRule, string> = { FULL_GROUP: 'grupo completo', ON_VISIT: 'também onde parar', ANY_LAND: 'qualquer terreno seu' };
const seconds = (value: number): string => `${value} s`;
const percent = (value: number): string => `${value}%`;
/** O que o anfitrião pode mudar: nome, valor de cada conjunto e limite. */
const choices: [name: string, show: (rules: TableRules) => string, limit: string][] = [
  ['Dinheiro inicial', (rules) => money(rules.startingCash), range('startingCash')],
  ['Salário no Início', (rules) => money(rules.salary), range('salary')],
  ['Fiança', (rules) => money(rules.bail), range('bail')],
  ['Primeira decisão do turno, com relógio', (rules) => seconds(rules.decisionSeconds), range('decisionSeconds', seconds)],
  ['Leilão do título recusado', (rules) => yesNo(rules.auctionOnDecline), 'sim ou não'],
  ['Duração do leilão', (rules) => seconds(rules.auctionSeconds), range('auctionSeconds', seconds)],
  ['Grupo completo dobra o aluguel do terreno vazio', (rules) => yesNo(rules.doublesFullGroupRent), 'sim ou não'],
  ['Onde construir', ({ buildRule }) => PLACES[buildRule], Object.values(PLACES).join(', ')],
  ['Prêmio na Praça Livre', (rules) => yesNo(rules.squarePrize), 'sim ou não'],
  ['Títulos no começo', (rules) => String(rules.startingTitles), STARTING_TITLES_OPTIONS.join(', ')],
  ['Festa nos bairros', (rules) => yesNo(rules.festival), 'sim ou não'],
  ['Casas antes do hotel', (rules) => String(rules.housesPerHotel), '3 ou 4'],
  ['Aluguel do hotel, sobre o da escritura', (rules) => percent(rules.hotelRentPercent), range('hotelRentPercent', percent)],
  ['Seguir sem quem está parado, sem relógio', (rules) => yesNo(rules.skipsIdle), 'sim ou não'],
];

const lands = GROUPS.flatMap((group) =>
  landsOfGroup(group.id).map((land) =>
    row(group.name, land.name, thousands(land.price), thousands(land.buildCost), ...land.rents.map(thousands)),
  ),
);
const cards = CARDS.map((card) => row(card.deck === 'OPORTUNIDADE' ? 'Oportunidade' : 'Contratempo', card.name, card.text));

const content = [
  '### Conjuntos de regras e limites (CR$)',
  table(
    ['Parâmetro', ...PRESETS.map(({ name }) => name), 'Limites'],
    [
      ...choices.map(([name, show, limit]) => row(name, ...PRESETS.map(({ rules }) => show(rules)), limit)),
      row(
        'Duração sugerida',
        ...PRESETS.map(({ timeLimitMinutes }) => (timeLimitMinutes === null ? 'até restar um' : `${timeLimitMinutes} min`)),
        `até restar um, ou ${TIME_LIMIT_OPTIONS.join(', ')} min`,
      ),
      row('Meta de patrimônio', ...PRESETS.map(() => 'sem meta'), `sem meta, ou ${GOAL_PERCENT_OPTIONS.join('%, ')}% do dinheiro inicial`),
    ],
  ),
  '### Parâmetros iguais em todas as mesas (CR$)',
  table(['Parâmetro', 'Valor'], parameters.map((cells) => row(...cells))),
  '### Propriedades (em milhares de CR$)',
  table(['Grupo', 'Propriedade', 'Preço', 'Construir', 'Básico', '1 casa', '2 casas', '3 casas', '4 casas', 'Hotel'], lands),
  '### Empresas (CR$)',
  table(
    ['Empresa', 'Setor', 'Preço', 'Taxa por ponto'],
    COMPANIES.map((item) => row(item.name, item.sector, money(item.price), money(item.feePerPoint))),
  ),
  '### Cartas',
  table(['Conjunto', 'Nome', 'Texto'], cards),
].join('\n\n');

const document = readFileSync(FILE, 'utf8');
const [before, rest] = document.split(START);
const after = rest?.split(END)[1];
if (before === undefined || after === undefined) throw new Error('Marcadores das tabelas não encontrados.');
writeFileSync(FILE, `${before}${START}\n\n${content}\n\n${END}${after}`);
console.log('docs/ECONOMY.md atualizado.');
