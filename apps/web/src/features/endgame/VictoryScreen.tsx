import { formatMoney, type GameEvent, type PublicGameState } from '@rota/shared';
import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS } from '../../components/art/palette';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { navigate } from '../../hooks/useRoute';
import { leaveRoom, rematch } from '../../services/client';
import { useClient } from '../../services/store';
import { describeEvent } from '../history/describeEvent';

const CONFETTI = 46;

function Confetti() {
  const pieces = useMemo(() => {
    const colors = Object.values(GROUP_COLORS);
    return Array.from({ length: CONFETTI }, (_, i) => ({
      left: `${(i * 37) % 100}%`,
      background: colors[i % colors.length],
      '--tempo': `${3 + ((i * 7) % 10) / 4}s`,
      '--atraso': `${((i * 13) % 20) / 10}s`,
      '--giro': `${((i * 97) % 900) - 450}deg`,
    }));
  }, []);
  return (
    <div className="papel-picado pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden" aria-hidden="true">
      {pieces.map((style, i) => (
        <i key={i} style={style as CSSProperties} />
      ))}
    </div>
  );
}

/** Momentos que contam a partida: falências, hotéis, negócios e os maiores aluguéis. */
function highlights(history: GameEvent[]): GameEvent[] {
  const rents = history
    .filter((event) => event.type === 'MONEY' && event.reason === 'RENT')
    .sort((a, b) => (b.type === 'MONEY' ? b.amount : 0) - (a.type === 'MONEY' ? a.amount : 0))
    .slice(0, 2);
  const moments = history
    .filter(
      (event) =>
        event.type === 'PLAYER_ELIMINATED' ||
        event.type === 'TRADE_ACCEPTED' ||
        (event.type === 'BUILT' && event.level === 5),
    )
    .slice(-5);
  return [...rents, ...moments].sort((a, b) => a.seq - b.seq);
}

function duration(game: PublicGameState): string {
  const minutes = Math.max(1, Math.round(((game.endedAt ?? game.startedAt) - game.startedAt) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

export function VictoryScreen({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const myId = useMyId();
  const history = useClient((state) => state.history);
  const isHost = useClient((state) => state.room?.hostId === state.session?.playerId);
  const { pending, run } = useAsync();
  const ref = useRef<HTMLDialogElement>(null);
  // Janela de verdade: o teclado e o leitor de tela não alcançam o tabuleiro que ficou atrás.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  const result = game.result!;
  const winner = game.players[result.winnerId]!;
  const best = result.standings[0]!;
  const moments = highlights(history);

  const facts = [
    ['Patrimônio final', formatMoney(best.netWorth)],
    ['Propriedades', String(best.lands)],
    ['Empresas', String(best.companies)],
    ['Casas e hotéis', `${best.houses} e ${best.hotels}`],
  ];

  return (
    <dialog
      ref={ref}
      aria-label="Fim de partida"
      className="rolagem m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto border-0 bg-cobalto p-0 text-papel"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <svg className="absolute inset-0 size-full" aria-hidden="true">
        <rect width="100%" height="100%" fill="url(#motivo-calcada)" />
      </svg>
      <Confetti />
      <div className="relative mx-auto max-w-3xl px-4 py-8 text-center">
        <PawnIcon pawn={winner.pawn} color={winner.color} className="mx-auto size-32 drop-shadow-lg" title={`Peão de ${winner.name}`} />
        <h1 className="placa mx-auto mt-2 w-fit px-8 py-3 text-4xl font-extrabold sm:text-5xl">
          {winner.id === myId ? 'Você venceu!' : `${winner.name} venceu!`}
        </h1>
        <p className="mt-4 text-lg">
          {result.reason === 'TIME_UP'
            ? 'O tempo acabou e a fortuna foi contada.'
            : 'Foi a última pessoa de pé no mercado.'}{' '}
          {duration(game)} de jogo, {game.turn === 1 ? '1 turno' : `${game.turn} turnos`}.
        </p>

        <div className="sobre-papel mt-6 overflow-hidden rounded-xl border-2 border-tinta bg-papel text-left text-tinta">
          <dl className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-tinta-media">{label}</dt>
                <dd className="dinheiro text-xl leading-tight">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto border-t-2 border-tinta">
            <table className="w-full text-sm sm:min-w-[34rem]">
              <thead>
                <tr className="text-left text-tinta-media">
                  <th className="px-5 py-2 font-semibold">Classificação</th>
                  <th className="px-5 text-right font-semibold sm:px-2">Patrimônio</th>
                  <th className="hidden px-2 text-right font-semibold sm:table-cell">Aluguéis recebidos</th>
                  <th className="hidden px-2 text-right font-semibold sm:table-cell">Aluguéis pagos</th>
                  <th className="hidden px-5 text-right font-semibold sm:table-cell">Voltas</th>
                </tr>
              </thead>
              <tbody>
                {result.standings.map(({ playerId, place, netWorth }) => {
                  const player = game.players[playerId]!;
                  return (
                    <tr key={playerId} className="border-t border-papel-sombra">
                      <td className="px-5 py-1.5 font-bold">
                        <span className="flex items-center gap-2">
                          {place}º
                          <PawnIcon pawn={player.pawn} color={player.color} className="size-8" />
                          {player.name}
                        </span>
                        {/* Em tela estreita as outras colunas viram uma linha: nada fica escondido para o lado. */}
                        <span className="block pb-1 text-xs leading-snug font-normal text-tinta-media sm:hidden">
                          Aluguéis: recebeu <span className="dinheiro">{formatMoney(player.stats.rentReceived)}</span>, pagou{' '}
                          <span className="dinheiro">{formatMoney(player.stats.rentPaid)}</span>.{' '}
                          {player.stats.laps === 1 ? '1 volta' : `${player.stats.laps} voltas`}.
                        </span>
                      </td>
                      <td className="dinheiro px-5 text-right align-top leading-[2.75rem] whitespace-nowrap sm:px-2">
                        {player.status === 'ACTIVE' ? formatMoney(netWorth) : player.status === 'BANKRUPT' ? 'Faliu' : 'Saiu'}
                      </td>
                      <td className="dinheiro hidden px-2 text-right sm:table-cell">{formatMoney(player.stats.rentReceived)}</td>
                      <td className="dinheiro hidden px-2 text-right sm:table-cell">{formatMoney(player.stats.rentPaid)}</td>
                      <td className="dinheiro hidden px-5 text-right sm:table-cell">{player.stats.laps}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {moments.length > 0 && (
            <div className="border-t-2 border-tinta p-5">
              <h2 className="font-extrabold">O que marcou a partida</h2>
              <ul className="mt-1.5 space-y-1 text-sm leading-snug">
                {moments.map((event) => (
                  <li key={event.seq}>{describeEvent(event, game.players)?.text}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {isHost && (
            <button type="button" className="botao botao-ouro" disabled={pending} onClick={() => run(rematch)}>
              Nova partida com a mesma mesa
            </button>
          )}
          <button type="button" className="botao botao-papel" onClick={onClose}>
            Ver o tabuleiro
          </button>
          <button
            type="button"
            className="botao botao-mesa"
            disabled={pending}
            onClick={() =>
              run(async () => {
                await leaveRoom();
                navigate('/');
              })
            }
          >
            Sair da sala
          </button>
        </div>
        {!isHost && <p className="mt-3 text-sm text-white/85">O anfitrião pode abrir uma nova partida com a mesma mesa.</p>}
      </div>
    </dialog>
  );
}
