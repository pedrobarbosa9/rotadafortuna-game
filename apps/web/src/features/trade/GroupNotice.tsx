import { getGroup, groupsCompletedByTrade } from '@rota/game-engine';
import type { GameView, PlayerId, Trade } from '@rota/shared';
import { Layers } from 'lucide-react';

interface GroupNoticeProps {
  game: GameView;
  terms: Pick<Trade, 'fromId' | 'toId' | 'offer' | 'request'>;
  myId: PlayerId;
}

/** Quem fica com um grupo inteiro se a troca acontecer. É o que mais pesa em um negócio, e o preço não mostra. */
export function GroupNotice({ game, terms, myId }: GroupNoticeProps) {
  const names = (playerId: PlayerId): string[] =>
    groupsCompletedByTrade(game, terms)
      .filter((item) => item.playerId === playerId)
      .map(({ groupId }) => getGroup(groupId).name);
  const lines = [terms.fromId, terms.toId]
    // Primeiro o que muda para quem lê.
    .sort((a, b) => Number(b === myId) - Number(a === myId))
    .flatMap((playerId) => {
      const groups = names(playerId);
      if (groups.length === 0) return [];
      const who = playerId === myId ? 'Você completa' : `${game.players[playerId]!.name} completa`;
      return [`${who} ${groups.length === 1 ? 'o grupo' : 'os grupos'} ${new Intl.ListFormat('pt-BR').format(groups)}.`];
    });
  if (lines.length === 0) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 font-semibold">
      <Layers className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{lines.join(' ')}</span>
    </p>
  );
}
