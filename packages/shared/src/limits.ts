/**
 * Os números que a página e o servidor combinam. Ficam longe dos esquemas porque a página os usa ao abrir, e a
 * biblioteca de validação que vem com os esquemas é um oitavo do peso dela: só é baixada para abrir um arquivo de replay.
 */

/** Sem 0/O, 1/I/L e U, que se confundem ao ditar o código por voz. */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ROOM_CODE_LENGTH = 6;
export const TIME_LIMIT_OPTIONS = [20, 30, 45, 60, 90, 120] as const;
/** A meta de patrimônio, em porcentagem do dinheiro inicial. O tamanho de cada uma foi medido: docs/ECONOMY.md. */
export const GOAL_PERCENT_OPTIONS = [150, 200, 300] as const;
/** Títulos que cada pessoa recebe, sorteados, antes do primeiro turno. O efeito de cada um: docs/ECONOMY.md. */
export const STARTING_TITLES_OPTIONS = [0, 2, 3] as const;
export const NAME_MAX_LENGTH = 16;
/** Dias sem atividade até a sala ser apagada. É o padrão do servidor e o que o aviso de privacidade promete. */
export const ROOM_RETENTION_DAYS = 30;

export const ROOM_PASSWORD = { min: 4, max: 64 } as const;

/** Até onde o anfitrião pode mudar cada número. Os motivos de cada limite estão em docs/ECONOMY.md. */
export const RULE_LIMITS = {
  startingCash: { min: 500_000, max: 4_000_000, step: 50_000 },
  salary: { min: 20_000, max: 400_000, step: 10_000 },
  bail: { min: 10_000, max: 300_000, step: 10_000 },
  decisionSeconds: { min: 30, max: 180, step: 5 },
  auctionSeconds: { min: 15, max: 60, step: 5 },
  hotelRentPercent: { min: 100, max: 200, step: 25 },
} as const;

/** Quantas vezes mais depressa andam dados e peões, na tela de quem pede e na mesa dos bots mais apressados. */
export const FAST_MOTION = 2;
/** Com esta espera, o bot conta a cena anterior já acelerada, e todas as telas da mesa a mostram assim. */
export const FAST_BOT_DELAY_MS = 500;
/** Quanto um bot espera antes de cada jogada, depois que a cena anterior acaba. */
export const BOT_DELAY_OPTIONS = [FAST_BOT_DELAY_MS, 1_000, 1_500, 2_000] as const;
/** O esperto joga para ganhar. O tranquilo deixa passar compras e é generoso nas trocas. */
export const BOT_LEVELS = ['CALM', 'SHARP'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** Assistindo ao mesmo tempo, por sala. */
export const MAX_SPECTATORS = 10;

/** Letras guardadas de um aviso de tela quebrada. */
export const CRASH_LIMITS = { message: 300, stack: 2_000 } as const;
