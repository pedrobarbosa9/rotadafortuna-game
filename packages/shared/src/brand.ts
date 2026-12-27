/** Identidade do produto. Trocar o nome do jogo é alterar apenas este arquivo. */
export const BRAND = {
  name: 'Rota da Fortuna',
  /** Quebra usada no logotipo (duas placas empilhadas). */
  logoLines: ['Rota da', 'Fortuna'],
  tagline: 'Compre, negocie e construa pelo Brasil.',
  version: '0.1.0',
  storagePrefix: 'rota-da-fortuna',
  /** Doação opcional. Aparece no início e no fim da partida, nunca durante, e não dá nada em troca (decisão 175). */
  donationUrl: 'https://livepix.gg/djpedro99',
} as const;

/** Nomes dos bots, do folclore brasileiro. Há mais nomes que lugares, e cada um tem um jeito de jogar (`styles.ts`, no mecanismo). */
export const BOT_NAMES = ['Saci', 'Iara', 'Curupira', 'Boitatá', 'Caipora', 'Cuca', 'Mapinguari', 'Boto', 'Mula', 'Matinta'] as const;
