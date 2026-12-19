/**
 * Gera as tabelas de docs/ECONOMY.md a partir dos dados do jogo.
 * Uso: npm run docs:economy
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CARDS, COMPANIES, GROUPS, RULESETS, landsOfGroup } from '../src';

const FILE = resolve(import.meta.dirname, '../../../docs/ECONOMY.md');
const START = '<!-- tabelas:inicio (geradas por npm run docs:economy) -->';
const END = '<!-- tabelas:fim -->';

const number = new Intl.NumberFormat('pt-BR');
const money = (value: number): string => number.format(value);
const thousands = (value: number): string => number.format(value / 1_000);
const row = (...cells: (string | number)[]): string => `| ${cells.join(' | ')} |`;
const table = (header: string[], rows: string[]): string =>
  [row(...header), row(...header.map(() => '---')), ...rows].join('\n');

const { economy } = RULESETS.tradicional;
const parameters: [string, string][] = [
  ['Dinheiro inicial', money(economy.startingCash)],
  ['Reserva total do banco', money(economy.bankReserve)],
  ['Salário no Início', money(economy.salary)],
  ['Fiança', money(economy.bail)],
  ['Malha Fina (imposto)', money(economy.taxAmount)],
  ['Restituição (bônus)', money(economy.bonusAmount)],
  ['Hipoteca', `${economy.mortgagePercent}% do preço`],
  ['Juros do resgate', `${economy.redeemInterestPercent}% da hipoteca`],
  ['Taxa de cartório na negociação de hipotecados', `${economy.mortgageTransferFeePercent}% da hipoteca`],
  ['Venda de construções', `${economy.buildingSalePercent}% do custo`],
  ['Aluguel básico com grupo completo', `× ${economy.monopolyRentMultiplier}`],
  ['Multiplicador de empresas (1 a 6)', economy.companyMultipliers.join(', ')],
  ['Estoque de casas e hotéis', `${economy.houseStock} e ${economy.hotelStock}`],
  ['Lance inicial e incremento', `${money(economy.auction.openingBid)} e ${money(economy.auction.minIncrement)}`],
];

const lands = GROUPS.flatMap((group) =>
  landsOfGroup(group.id).map((land) =>
    row(group.name, land.name, thousands(land.price), thousands(land.buildCost), ...land.rents.map(thousands)),
  ),
);
const cards = CARDS.map((card) => row(card.deck === 'OPORTUNIDADE' ? 'Oportunidade' : 'Contratempo', card.name, card.text));

const content = [
  '### Parâmetros gerais (CR$)',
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
