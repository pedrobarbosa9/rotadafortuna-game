import { getTitle } from '@rota/game-engine';
import { formatMoney } from '@rota/shared';
import { PawnIcon } from '../../components/art/PawnIcon';
import { Modal } from '../../components/Modal';
import { useGame, useIsReplay, useMyId } from '../../hooks/useGame';
import { onlyBotsRemain } from '../ending/ending';
import { setScene, useClient } from '../../services/store';

/** Resumo do que aconteceu com os bens de quem saiu. */
export function EliminationNotice() {
  const game = useGame();
  const myId = useMyId();
  const event = useClient((state) => state.scene.elimination);
  const seats = useClient((state) => state.room?.players);
  // No replay, uma janela a fechar interromperia a cena: o resumo da mesa já conta o que houve.
  const isReplay = useIsReplay();
  // Se a saída encerrou a partida, a tela de fim já a conta, e esta surgiria no lugar do tabuleiro.
  if (!event || isReplay || game.phase === 'GAME_OVER') return null;

  const player = game.players[event.playerId]!;
  const isMe = event.playerId === myId;
  const toBank = event.creditorId === 'BANK';
  const receiver = toBank ? 'o banco' : game.players[event.creditorId]!.name;
  const heading =
    event.status === 'BANKRUPT'
      ? isMe
        ? 'Você faliu'
        : `${player.name} faliu`
      : `${player.name} deixou a partida`;
  const close = (): void => setScene({ elimination: null });

  return (
    <Modal
      title={heading}
      onClose={close}
      width="27rem"
      header={
        <div className="flex items-center gap-3 px-5 pt-5 pr-14">
          <PawnIcon pawn={player.pawn} color={player.color} className="size-14 rotate-[78deg]" />
          <h2 className="text-2xl leading-tight font-extrabold">{heading}</h2>
        </div>
      }
    >
      <div className="px-5 pt-3 pb-5">
        <p className="leading-snug text-tinta-media">
          {toBank
            ? 'Os títulos voltam livres ao tabuleiro e podem ser comprados de novo.'
            : `Tudo o que restou passa para ${receiver}. Títulos hipotecados continuam hipotecados.`}
        </p>
        <dl className="mt-3 space-y-1 border-y-2 border-tinta py-2">
          <Row label="Dinheiro" value={formatMoney(event.cash)} />
          {event.buildingsValue > 0 && (
            <Row label="Construções vendidas ao banco" value={formatMoney(event.buildingsValue)} />
          )}
          {event.cardIds.length > 0 && <Row label="Cartas de saída" value={String(event.cardIds.length)} />}
          <Row label="Títulos" value={String(event.propertyIds.length)} />
        </dl>
        {event.propertyIds.length > 0 && (
          <p className="mt-2 text-sm leading-snug">
            {new Intl.ListFormat('pt-BR').format(event.propertyIds.map((id) => getTitle(id).name))}.
          </p>
        )}
        {isMe && (
          <p className="mt-3 font-semibold">
            {onlyBotsRemain(game, myId, seats)
              ? 'Só restam bots em jogo. Assista até o fim ou encerre quando quiser: vence quem tiver o maior patrimônio.'
              : 'Você pode continuar assistindo até o fim.'}
          </p>
        )}
        <button type="button" className="botao botao-ouro mt-4 w-full" onClick={close}>
          Voltar à mesa
        </button>
      </div>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="dinheiro">{value}</dd>
    </div>
  );
}
