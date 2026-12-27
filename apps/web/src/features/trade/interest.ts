import { getProperty, getTitle, landsOfGroup } from '@rota/game-engine';
import type { GameView, PlayerId, PropertyId } from '@rota/shared';

/** O que um título representa para quem o receberia: quantos do mesmo grupo a pessoa já tem, e se ele fecha o grupo. */
export interface Interest {
  held: number;
  total: number;
  closes: boolean;
}

/**
 * Se o título completa ou aproxima alguém de um grupo. Está tudo no tabuleiro, mas procurar casa por casa é o que mais
 * demora, e é o que mais convence: ver "O que uma pessoa ouve dos bots", em docs/ECONOMY.md. Não diz se a troca é boa.
 * `leaving` são os títulos que essa pessoa entrega na mesma troca: com eles fora, o grupo não fecha.
 */
export function interestOf(state: GameView, propertyId: PropertyId, receiverId: PlayerId, leaving: readonly PropertyId[] = []): Interest | null {
  const title = getTitle(propertyId);
  if (title.kind !== 'LAND') return null;
  const others = landsOfGroup(title.groupId).filter(({ id }) => id !== propertyId);
  const held = others.filter(({ id }) => getProperty(state, id).ownerId === receiverId && !leaving.includes(id)).length;
  return held === 0 ? null : { held, total: others.length + 1, closes: held === others.length };
}

export function interestText({ held, total, closes }: Interest, receiver: { name: string; isMe: boolean }): string {
  if (closes) return receiver.isMe ? 'Fecha o seu grupo' : `Fecha o grupo de ${receiver.name}`;
  return `${receiver.isMe ? 'Você' : receiver.name} já tem ${held} de ${total}`;
}
