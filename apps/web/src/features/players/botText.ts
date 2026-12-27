import { styleOfBot } from '@rota/game-engine';
import type { BotLevel } from '@rota/shared';

/**
 * Que bot é este, no cartão do lobby. A mesa inteira vê: o nível é escolha de quem hospeda, e ninguém deve jogar sem saber
 * dele. O cartão é estreito, e o jeito de jogar do tranquilo fica para a ficha.
 */
export const botLabel = (name: string, level: BotLevel): string => (level === 'CALM' ? 'Bot tranquilo' : `Bot que ${styleOfBot(name).label}`);

export const botTitle = (name: string, level: BotLevel): string => `${level === 'CALM' ? 'Bot tranquilo' : 'Bot'} que ${styleOfBot(name).label}.`;

/** O que esperar dele, na ficha. */
export function botHint(name: string, level: BotLevel): string {
  const calm = level === 'CALM' ? ' No nível tranquilo, deixa passar metade das compras e aceita trocas um pouco piores para ele.' : '';
  return `${styleOfBot(name).hint}${calm} Sabe só o que está à vista de todos.`;
}
