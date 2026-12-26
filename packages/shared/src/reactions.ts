/**
 * O que se pode dizer à mesa. A lista é fechada: sem texto livre não há o que moderar, nem o que guardar. As chaves
 * viajam na rede; mudar uma quebra quem ainda está com a página antiga aberta.
 */
export const REACTIONS = {
  gostei: '👍',
  risada: '😂',
  pensando: '🤔',
  susto: '😱',
  festa: '🎉',
  porFavor: '🙏',
  boaSorte: 'Boa sorte!',
  boaJogada: 'Boa jogada!',
  pagueMe: 'Pague-me!',
  sorte: 'Isso foi sorte',
  boaCompra: 'Boa compra',
  grupoCompleto: 'Grupo completo!',
  cuidadoAluguel: 'Cuidado com o aluguel',
  // De quem recusa um negócio. É também como um bot diz o quanto a proposta passou longe.
  faltouPouco: 'Faltou pouco',
  queroMais: 'Quero bem mais',
  nemPensar: 'Nem pensar',
} as const;

export type ReactionId = keyof typeof REACTIONS;
export const REACTION_IDS = Object.keys(REACTIONS) as [ReactionId, ...ReactionId[]];

/** Como cada figura é lida em voz alta. As mensagens já são texto. */
export const REACTION_NAMES: Partial<Record<ReactionId, string>> = {
  gostei: 'gostei',
  risada: 'risada',
  pensando: 'pensando',
  susto: 'susto',
  festa: 'festa',
  porFavor: 'por favor',
};
