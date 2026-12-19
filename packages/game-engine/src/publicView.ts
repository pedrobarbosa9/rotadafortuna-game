import type { GameState, PublicGameState } from '@rota/shared';

/** Versão do estado que pode sair do servidor: a ordem dos baralhos nunca vai junto. */
export function toPublicState(state: GameState): PublicGameState {
  const { decks, ...view } = state;
  const count = (deck: GameState['decks']['OPORTUNIDADE']): { draw: number; discard: number } => ({
    draw: deck.draw.length,
    discard: deck.discard.length,
  });
  return {
    ...view,
    decks: { OPORTUNIDADE: count(decks.OPORTUNIDADE), CONTRATEMPO: count(decks.CONTRATEMPO) },
  };
}
