/** Outra porta permite rodar a partida longa e os demais testes ao mesmo tempo. Só os testes leem isto. */
export const GAME_PORT = Number(process.env.E2E_PORT ?? 3901);
export const CONTROL_PORT = GAME_PORT + 1;
