/** Dinheiro é sempre um inteiro em créditos (CR$). Nunca use ponto flutuante. */
export type Money = number;

const formatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** Espaço que não quebra: "CR$" nunca fica sozinho no fim de uma linha. */
const NBSP = '\u00a0';

/** 1500000 -> "CR$ 1.500.000" */
export function formatMoney(amount: Money): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}CR$${NBSP}${formatter.format(Math.abs(amount))}`;
}

/** Versão curta para as casas do tabuleiro: 70000 -> "70 mil", 1500000 -> "1,5 mi". */
export function formatMoneyShort(amount: Money): string {
  if (amount >= 1_000_000) {
    return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(amount / 1_000_000)}${NBSP}mi`;
  }
  if (amount >= 1_000) {
    return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(amount / 1_000)}${NBSP}mil`;
  }
  return formatter.format(amount);
}

/** Percentual inteiro de um valor, arredondado para baixo. percentOf(70000, 50) -> 35000 */
export function percentOf(amount: Money, percent: number): Money {
  return Math.floor((amount * percent) / 100);
}
