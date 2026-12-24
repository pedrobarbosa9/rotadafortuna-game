import { FAST_BOT_DELAY_MS, type RoomView } from '@rota/shared';

/**
 * Se há bot na mesa jogando no ritmo mais rápido, no lugar dele ou no de quem caiu. O servidor não espera a cena no
 * ritmo normal, e a tela que não acompanhasse ficaria para trás.
 */
export const hasFastBots = ({ settings, players }: Pick<RoomView, 'settings' | 'players'>): boolean =>
  settings.botDelayMs === FAST_BOT_DELAY_MS && players.some(({ isBot, playedByBot }) => isBot || playedByBot);
