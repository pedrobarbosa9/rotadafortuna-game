/**
 * Milissegundos que só andam para a frente. A hora do sistema pode ser acertada a qualquer momento, e uma espera medida
 * por ela ficaria horas mais longa. Serve para o que vive só na memória; o que é gravado ou mostrado precisa da hora de
 * verdade, e quem trata dos saltos dela é o `ClockWatch`.
 */
export const steadyNow = (): number => performance.now();
