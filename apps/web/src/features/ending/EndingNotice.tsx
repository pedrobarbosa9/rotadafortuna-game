import { activePlayers } from '@rota/game-engine';
import { Flag } from 'lucide-react';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { act } from '../../services/client';
import { useClient } from '../../services/store';
import { awaitsMyVote, standingText } from './ending';

/** A proposta aberta de encerrar: quem ainda não respondeu decide, e quem já concordou vê quem falta. */
export function EndingNotice() {
  const game = useGame();
  const myId = useMyId();
  const seats = useClient((state) => state.room?.players);
  const { pending, run } = useAsync();
  const { ending } = game;
  if (!ending || game.players[myId]?.status !== 'ACTIVE') return null;
  const answer = (agrees: boolean): void => run(() => act({ type: 'ANSWER_END', proposalId: ending.id, agrees }));

  if (!awaitsMyVote(game, myId)) {
    const missing = activePlayers(game)
      .filter(({ id }) => !ending.votes.includes(id))
      .map(({ id, name }) => {
        const seat = seats?.find((item) => item.id === id);
        return seat && !seat.connected && !seat.playedByBot ? `${name} (sem conexão)` : name;
      });
    return (
      <article className="flex items-center gap-3 rounded-lg bg-mesa-alta p-3 text-sm leading-snug" aria-label="Encerrar a partida">
        <Flag className="size-5 shrink-0 text-ouro" aria-hidden="true" />
        <p className="flex-1">Para encerrar a partida, falta a resposta de {new Intl.ListFormat('pt-BR').format(missing)}.</p>
        <button type="button" className="botao botao-mesa botao-compacto" disabled={pending} onClick={() => answer(false)}>
          Voltar atrás
        </button>
      </article>
    );
  }
  return (
    <article
      className="aparecer sobre-papel rounded-lg border-2 border-ouro bg-papel p-3 text-sm leading-snug text-tinta"
      aria-label="Encerrar a partida"
    >
      <p className="flex items-center gap-2 text-base font-extrabold">
        <Flag className="size-5 shrink-0" aria-hidden="true" />
        {game.players[ending.votes[0]!]!.name} propõe encerrar a partida
      </p>
      <p className="mt-1.5">Vence quem tem o maior patrimônio agora. {standingText(game, myId)}</p>
      <p className="mt-1 text-tinta-media">Só acaba se a mesa inteira concordar.</p>
      <div className="mt-3 flex flex-wrap gap-2 toque:gap-3">
        <ConfirmTap className="botao botao-esmeralda botao-compacto" disabled={pending} onConfirm={() => answer(true)}>
          Concordar
        </ConfirmTap>
        <button type="button" className="botao botao-papel botao-compacto" disabled={pending} onClick={() => answer(false)}>
          Continuar jogando
        </button>
      </div>
    </article>
  );
}
