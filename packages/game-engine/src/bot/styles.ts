import type { BOT_NAMES, BotLevel } from '@rota/shared';
import { TUNING, type Tuning } from './tuning';

/** Um jeito de jogar. Muda só o peso que o bot dá a cada coisa: ele continua sabendo e podendo o mesmo que os outros. */
export interface BotStyle {
  /** O que ele mais faz: completa "Bot que…". */
  label: string;
  /** O que esperar dele, para quem abre a ficha durante a partida. */
  hint: string;
  tuning: Tuning;
}

const style = (label: string, hint: string, change: Partial<Tuning>): BotStyle => ({ label, hint, tuning: { ...TUNING, ...change } });

/**
 * Medidos em torneios contra o bot equilibrado (docs/ECONOMY.md): são diferentes, e nenhum é o fraco da mesa. Mexeu em um
 * número? Meça de novo.
 */
export const BOT_STYLES = {
  BOLD: style('arrisca', 'Constrói mais que os outros e fica com pouco dinheiro: um aluguel alto pode pegá-lo desprevenido.', {
    caution: 0.5,
    fear: 0.4,
    pocket: 30_000,
    trust: 0.6,
  }),
  DEALER: style('negocia', 'Fecha trocas por uma vantagem menor do que os outros pediriam.', {
    accept: 0.002,
    want: 0.015,
    leave: 0.035,
  }),
  KEEPER: style('guarda', 'Dá mais valor aos títulos: disputa leilões até mais alto e cobra caro para se desfazer de um.', {
    titleWorth: 0.95,
    accept: 0.03,
    hopeOwned: 0.09,
  }),
  SAVER: style('poupa', 'Separa dinheiro para os aluguéis antes de construir, e por isso constrói menos.', {
    caution: 1.5,
    fear: 0.7,
    pocket: 80_000,
  }),
  STEADY: style('equilibra', 'Pesa títulos, obras e dinheiro sem preferir nenhum.', {}),
} as const satisfies Record<string, BotStyle>;

/** O jeito vem com o nome: quem jogou contra a Cuca ontem sabe o que esperar dela hoje, e não há nada a mais para gravar. */
const STYLE_OF = {
  Saci: BOT_STYLES.BOLD,
  Iara: BOT_STYLES.DEALER,
  Curupira: BOT_STYLES.KEEPER,
  Boitatá: BOT_STYLES.SAVER,
  Cuca: BOT_STYLES.STEADY,
  Boto: BOT_STYLES.DEALER,
  Caipora: BOT_STYLES.KEEPER,
  Mula: BOT_STYLES.BOLD,
  Mapinguari: BOT_STYLES.SAVER,
  Matinta: BOT_STYLES.STEADY,
} satisfies Record<(typeof BOT_NAMES)[number], BotStyle>;
const styles = new Map<string, BotStyle>(Object.entries(STYLE_OF));

/** O jeito de um bot pelo nome dele. Sem nome, no lugar de uma pessoa, ou com um que já não existe, ele joga equilibrado. */
export const styleOfBot = (name: string | null): BotStyle => styles.get(name ?? '') ?? BOT_STYLES.STEADY;

/** Que parte da mesa ele aceita perder em uma troca, no nível tranquilo. */
const CALM_GENEROSITY = 0.05;

/** O jeito do bot no nível da mesa. A outra metade do nível tranquilo, as compras que ele deixa passar, é `BotTable.isCalm`. */
export function tuningOfBot(name: string | null, level: BotLevel): Tuning {
  const { tuning } = styleOfBot(name);
  return level === 'SHARP' ? tuning : { ...tuning, accept: tuning.accept - CALM_GENEROSITY };
}
