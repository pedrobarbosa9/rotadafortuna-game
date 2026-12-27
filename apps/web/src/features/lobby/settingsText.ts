import { CLASSIC, MIN_DECISION_MS, createRuleset, presetOf, worthGoalOf } from '@rota/game-engine';
import { STARTING_TITLES_OPTIONS, formatMoney, type RoomSettings, type TableRules } from '@rota/shared';

export const durationLabel = (minutes: number | null): string =>
  minutes === null ? 'Até restar um' : minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;

const seconds = (value: number): string => `${value} s`;
const LEAST_SECONDS = MIN_DECISION_MS / 1_000;

/** "1,5 milhão" cabe em um botão; "CR$ 1.500.000", não. */
export function shortMoney(value: number): string {
  if (value < 1_000_000) return `${value / 1_000} mil`;
  const millions = value / 1_000_000;
  return `${millions.toLocaleString('pt-BR')} ${millions < 2 ? 'milhão' : 'milhões'}`;
}

/** Como a partida acaba: pelo relógio, pela meta, pelo que vier antes ou quando restar um. */
function endingLabel(settings: RoomSettings): string {
  const { timeLimitMinutes } = settings;
  const goal = worthGoalOf(settings);
  const duration = durationLabel(timeLimitMinutes).toLowerCase();
  if (goal === null) return duration;
  // O sorteio só acontece no início: até lá não dá para somar o valor dele.
  const goalText = `meta de ${formatMoney(goal)}${settings.rules.startingTitles > 0 ? ' mais os títulos do começo' : ''}`;
  return timeLimitMinutes === null ? goalText : `${duration} ou ${goalText}`;
}

/** Como se vence, em uma ou duas frases. Os prazos de cada decisão ficam na ajuda. */
export function durationText({ timeLimitMinutes, goalPercent, rules }: RoomSettings): string {
  if (timeLimitMinutes !== null) {
    return `Quando o tempo acabar, vence o maior patrimônio. As construções contam ${createRuleset(rules).economy.buildingSalePercent}% do que custaram.`;
  }
  return goalPercent === null
    ? 'Vence a última pessoa que não falir. Pode passar de duas horas.'
    : 'Sem relógio: a partida acaba na meta, ou quando só uma pessoa não tiver falido.';
}

/** Uma linha para quem vai entrar: o que mais pesa na decisão. */
export function settingsSummary(settings: RoomSettings): string {
  const { rules } = settings;
  return [
    `Partida ${presetOf(rules).name.toLowerCase()}`,
    `${formatMoney(rules.startingCash)} para começar`,
    `salário de ${formatMoney(rules.salary)}`,
    rules.auctionOnDecline ? 'com leilão' : 'sem leilão',
    ...(rules.buildRule === 'FULL_GROUP' ? [] : [rules.buildRule === 'ON_VISIT' ? 'construção onde parar' : 'construção em qualquer terreno']),
    ...(rules.festival ? ['festa na Praça Livre'] : []),
    ...(rules.startingTitles > 0 ? [`${rules.startingTitles} títulos para cada no começo`] : []),
    endingLabel(settings),
  ].join(' · ');
}

interface RuleName<R extends keyof TableRules = keyof TableRules> {
  rule: R;
  label: string;
  show: (value: TableRules[R]) => string;
}

/** Um parâmetro da mesa: como se chama, o que muda no jogo e as opções à mão. Os limites são do servidor. */
export interface RuleText<R extends keyof TableRules = keyof TableRules> extends RuleName<R> {
  /** Uma frase, ou uma para cada opção quando elas mudam coisas diferentes. */
  effect: string | ((value: TableRules[R]) => string);
  choices: readonly TableRules[R][];
}

function describe<R extends keyof TableRules>(text: RuleText<R>): RuleText;
function describe<R extends keyof TableRules>(text: RuleName<R>): RuleName;
function describe(text: unknown): unknown {
  return text;
}

/**
 * O que dá para mudar na tela, na ordem em que se costuma querer. São poucas de propósito: cada opção a mais atrasa quem só
 * quer jogar. Entra aqui o que muda o jeito de jogar, e não o ajuste fino de um valor.
 */
export const TABLE_RULES: readonly RuleText[] = [
  describe({
    rule: 'auctionOnDecline',
    label: 'Título que alguém recusou',
    effect: 'Com leilão, todos disputam na hora o que uma pessoa não quis comprar.',
    choices: [false, true],
    show: (isOn) => (isOn ? 'Com leilão' : 'Continua livre'),
  }),
  describe({
    rule: 'buildRule',
    label: 'Onde construir',
    effect: (rule) =>
      ({
        FULL_GROUP: 'Juntar todos os terrenos de uma cor é a chave da partida.',
        ON_VISIT: 'Sem o grupo, cada parada em um terreno seu vale uma construção ali.',
        ANY_LAND: 'As casas aparecem desde a primeira volta. A partida cai pela metade, e a sorte pesa mais que as trocas.',
      })[rule],
    choices: ['FULL_GROUP', 'ON_VISIT', 'ANY_LAND'],
    show: (rule) => ({ FULL_GROUP: 'Grupo completo', ON_VISIT: 'Também onde parar', ANY_LAND: 'Qualquer terreno seu' })[rule],
  }),
  describe({
    rule: 'festival',
    label: 'Praça Livre',
    effect: (has) =>
      has
        ? 'Quem para ali leva a festa para um título seu, que cobra aluguel em dobro até alguém a levar para outro.'
        : 'Uma casa de descanso: não se paga nem se recebe.',
    choices: [false, true],
    show: (has) => (has ? 'Com festa' : 'Só descanso'),
  }),
  describe({
    rule: 'startingTitles',
    label: 'Títulos no começo',
    effect: (count) =>
      count === 0
        ? 'Todos começam só com dinheiro.'
        : 'Cada pessoa recebe títulos sorteados, e quem fica com os mais baratos ganha a diferença. As trocas e as casas vêm logo: bom para partidas curtas.',
    choices: STARTING_TITLES_OPTIONS,
    show: (count) => (count === 0 ? 'Nenhum' : `${count} para cada`),
  }),
  describe({
    rule: 'startingCash',
    label: 'Dinheiro inicial',
    effect: 'Mais dinheiro compra mais títulos no começo e adia as falências.',
    choices: [1_000_000, 1_500_000, 2_000_000, 3_000_000],
    show: shortMoney,
  }),
  describe({
    rule: 'salary',
    label: 'Salário por volta',
    effect: 'Alto, sustenta quem está perdendo. Baixo, apressa o fim.',
    choices: [50_000, 70_000, 100_000, 120_000, 200_000],
    show: shortMoney,
  }),
  describe({
    rule: 'decisionSeconds',
    label: 'Prazo da primeira decisão do turno',
    effect: `As decisões seguintes usam o que sobrar, com pelo menos ${LEAST_SECONDS} segundos.`,
    choices: [30, 45, 60, 90, 150],
    show: seconds,
  }),
];

export interface RuleFact {
  label: string;
  value: string;
  /** Como é na Clássica, quando aqui é diferente. */
  usual: string | null;
}

/** Já foram opções da tela. Uma sala de antes ainda pode tê-las diferentes, e a mesa precisa saber. */
const SETTLED_RULES = [
  describe({ rule: 'bail', label: 'Fiança', show: shortMoney }),
  describe({ rule: 'doublesFullGroupRent', label: 'Grupo completo, terreno vazio', show: (doubles) => (doubles ? 'Aluguel dobra' : 'Aluguel igual') }),
  describe({ rule: 'housesPerHotel', label: 'Casas antes do hotel', show: String }),
  describe({ rule: 'hotelRentPercent', label: 'Aluguel do hotel', show: (percent) => `${percent}%` }),
  describe({ rule: 'auctionSeconds', label: 'Duração do leilão', show: seconds }),
  describe({ rule: 'skipsIdle', label: 'Quem está conectado e não joga', show: (skips) => (skips ? 'Pode seguir sem' : 'Sempre espera') }),
];

/** As regras da mesa, com o que muda para quem só conhece as do livro. */
export function ruleFacts(rules: TableRules): RuleFact[] {
  const changed = SETTLED_RULES.filter(({ rule }) => rules[rule] !== CLASSIC.rules[rule]);
  return [...TABLE_RULES, ...changed].map(({ rule, label, show }) => ({
    label,
    value: show(rules[rule]),
    usual: rules[rule] === CLASSIC.rules[rule] ? null : show(CLASSIC.rules[rule]),
  }));
}
