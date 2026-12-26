/**
 * Os números que definem o jeito de jogar. Saíram de torneios entre versões do bot (docs/ECONOMY.md), e não de regras do
 * jogo.
 */
export const TUNING = {
  /** Visitas de adversários que entram na conta de aluguel de uma partida sem hora para acabar. */
  horizon: 37,
  /** Quanto pesa a obra que hoje não cabe no dinheiro, mas vai caber: um grupo inteiro não deixa de ser perigoso. */
  someday: 0.6,
  /** O dinheiro que uma pessoa costuma juntar para uma obra dessas. Um grupo caro demais nunca sai do papel. */
  savings: 500_000,
  /** Quanto vale um título parado, sobre o preço: dá para hipotecar, trocar e impedir o grupo de alguém. */
  titleWorth: 0.85,
  buildingWorth: 0.6,
  /** Chance de conseguir uma peça que falta: livre, dividida entre quem pode chegar antes, ou já com outra pessoa. */
  hopeFree: 0.75,
  hopeOwned: 0.07,
  /** Quantos desvios acima do gasto esperado ficam guardados para aluguéis. */
  caution: 1,
  /** Quanto do que ainda se pode hipotecar conta como dinheiro: resgatar custa juros, e até lá o título não cobra. */
  trust: 0.5,
  /** Quanto pesa cada real que falta nessa reserva. */
  fear: 0.5,
  /** Menos do que isto em caixa e qualquer carta já vira dívida. */
  pocket: 45_000,
  // Quanto a parte de cada um na mesa precisa crescer para um negócio valer a pena, em relação ao que já é.
  /** Para o bot aceitar o que lhe propõem. */
  accept: 0.01,
  /** O que ele deixa para o outro lado, para a proposta ter chance de ser aceita. */
  leave: 0.03,
  /** O que ele precisa ganhar para se dar ao trabalho de propor. */
  want: 0.03,
};
export type Tuning = Readonly<typeof TUNING>;
