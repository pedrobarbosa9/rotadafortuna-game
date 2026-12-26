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
    ...(rules.squarePrize ? ['prêmio na Praça Livre'] : []),
    ...(rules.festival ? ['festa nos bairros'] : []),
    ...(rules.startingTitles > 0 ? [`${rules.startingTitles} títulos para cada no começo`] : []),
    endingLabel(settings),
  ].join(' · ');
}

/** Um parâmetro da mesa: como se chama, o que muda no jogo e as opções à mão. Os limites são do servidor. */
export interface RuleText<R extends keyof TableRules = keyof TableRules> {
  rule: R;
  label: string;
  /** Uma frase, ou uma para cada opção quando elas mudam coisas diferentes. */
  effect: string | ((value: TableRules[R]) => string);
  choices: readonly TableRules[R][];
  show: (value: TableRules[R]) => string;
}

const describe = <R extends keyof TableRules>(text: RuleText<R>): RuleText => text as unknown as RuleText;

/** Na ordem em que se costuma querer mudar. */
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
    rule: 'squarePrize',
    label: 'Praça Livre',
    effect: (has) =>
      has
        ? 'Impostos, multas de cartas e fianças ficam ali, e quem parar leva tudo.'
        : 'Uma casa de descanso: não se paga nem se recebe.',
    choices: [false, true],
    show: (has) => (has ? 'Com prêmio' : 'Só descanso'),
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
    rule: 'festival',
    label: 'Festa nos bairros',
    effect: (has) =>
      has
        ? 'Um grupo sorteado cobra aluguel em dobro por duas rodadas, e então a festa muda de lugar.'
        : 'O aluguel só muda com construções e grupos.',
    choices: [false, true],
    show: (has) => (has ? 'Com festa' : 'Sem festa'),
  }),
  describe({
    rule: 'startingCash',
    label: 'Dinheiro inicial',
    effect: 'Mais dinheiro compra mais títulos no começo e adia as falências.',
    choices: [500_000, 1_000_000, 1_500_000, 2_000_000, 2_500_000, 3_000_000, 4_000_000],
    show: shortMoney,
  }),
  describe({
    rule: 'salary',
    label: 'Salário por volta',
    effect: 'Alto, sustenta quem está perdendo. Baixo, apressa o fim.',
    choices: [20_000, 50_000, 70_000, 100_000, 150_000, 200_000, 400_000],
    show: shortMoney,
  }),
  describe({
    rule: 'bail',
    label: 'Fiança',
    effect: 'Quanto custa sair da detenção sem esperar uma dupla.',
    choices: [10_000, 50_000, 100_000, 200_000, 300_000],
    show: shortMoney,
  }),
  describe({
    rule: 'doublesFullGroupRent',
    label: 'Grupo completo, terreno vazio',
    effect: 'Se dobra, completar uma cor já rende antes da primeira casa.',
    choices: [true, false],
    show: (doubles) => (doubles ? 'Aluguel dobra' : 'Aluguel igual'),
  }),
  describe({
    rule: 'housesPerHotel',
    label: 'Casas antes do hotel',
    effect: 'Com três, o hotel chega antes e custa uma construção a menos.',
    choices: [3, 4],
    show: String,
  }),
  describe({
    rule: 'hotelRentPercent',
    label: 'Aluguel do hotel',
    effect: '100% é o valor da escritura. Acima disso, parar em um hotel derruba mais gente.',
    choices: [100, 125, 150, 175, 200],
    show: (percent) => `${percent}%`,
  }),
  describe({
    rule: 'decisionSeconds',
    label: 'Prazo da primeira decisão do turno',
    effect: `Só na partida com tempo. As decisões seguintes usam o que sobrar, com pelo menos ${LEAST_SECONDS} segundos.`,
    choices: [30, 45, 60, 90, 120, 150, 180],
    show: seconds,
  }),
  describe({
    rule: 'auctionSeconds',
    label: 'Duração do leilão',
    effect: 'Só com leilão. Os dez primeiros lances garantem pelo menos metade deste tempo, e os outros, um pouco menos.',
    choices: [15, 20, 30, 45, 60],
    show: seconds,
  }),
  describe({
    rule: 'skipsIdle',
    label: 'Quem está conectado e não joga',
    effect: 'Depois de alguns minutos de espera, a mesa pode seguir sem a pessoa. Na partida com tempo isso vale sempre.',
    choices: [true, false],
    show: (skips) => (skips ? 'Pode seguir sem' : 'Sempre espera'),
  }),
];

export interface RuleFact {
  label: string;
  value: string;
  /** Como é na Clássica, quando aqui é diferente. */
  usual: string | null;
}

/** As regras da mesa, com o que muda para quem só conhece as do livro. */
export function ruleFacts(rules: TableRules): RuleFact[] {
  return TABLE_RULES.map(({ rule, label, show }) => ({
    label,
    value: show(rules[rule]),
    usual: rules[rule] === CLASSIC.rules[rule] ? null : show(CLASSIC.rules[rule]),
  }));
}
