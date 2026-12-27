import { selectHighlights } from '@rota/game-engine';
import { formatMoney, type GameOverReason } from '@rota/shared';
import { Film, Medal, Share2 } from 'lucide-react';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { PawnIcon } from '../../components/art/PawnIcon';
import { GROUP_COLORS } from '../../components/art/palette';
import { DonationLine } from '../../components/Donation';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMyId } from '../../hooks/useGame';
import { useModalDialog } from '../../hooks/useModalDialog';
import { navigate, roomPath, watchPath } from '../../hooks/useRoute';
import { fetchReplay, leaveRoom, rematch } from '../../services/client';
import { useClient } from '../../services/store';
import { describeEvent } from '../history/describeEvent';
import { NoticesOffer } from '../preferences/NoticesOffer';
import { NewAchievements } from '../record/NewAchievements';
import { openReplay } from '../replay/player';
import { ShareResult } from './ShareResult';
import { medalsOf } from './medals';
import { gameDuration, summarize } from './resultText';
import { RoomScore } from './RoomScore';
import { WorthStory } from './WorthStory';

const CONFETTI = 46;

const ENDINGS: Record<GameOverReason, string> = {
  TIME_UP: 'O tempo acabou e a fortuna foi contada.',
  AGREEMENT: 'A mesa decidiu encerrar, e a fortuna foi contada.',
  GOAL: 'Foi a primeira pessoa a começar a vez na meta de patrimônio.',
  LAST_STANDING: 'Foi a última pessoa de pé no mercado.',
};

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

export function VictoryScreen({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const myId = useMyId();
  const highlights = useClient((state) => state.highlights);
  const history = useClient((state) => state.history);
  const isHost = useClient((state) => state.room?.hostId === state.session?.playerId);
  const roomCode = useClient((state) => state.room?.code ?? '');
  const isWatching = useClient((state) => state.watching !== null);
  const [isSharing, setIsSharing] = useState(false);
  const { pending, run } = useAsync();
  const ref = useRef<HTMLDialogElement>(null);
  // Janela de verdade: o teclado e o leitor de tela não alcançam o tabuleiro que ficou atrás.
  useModalDialog(ref);
  const result = game.result!;
  const winner = game.players[result.winnerId]!;
  const best = result.standings[0]!;
  // Sem a lista do servidor, vale a desta tela, que pode ser mais curta para quem atualizou a página.
  const moments = highlights ?? selectHighlights(history);

  const medals = medalsOf(game);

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
        // Como em `Modal`: fechar a janela de compartilhar com Esc, ou com o gesto de voltar, levaria esta junto.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      {/* Presa à janela: presa ao conteúdo, a estampa acabaria no meio quando a página rolasse. */}
      <svg className="fixed inset-0 size-full" aria-hidden="true">
        <rect width="100%" height="100%" fill="url(#motivo-calcada)" />
      </svg>
      <div
        className="raios absolute inset-x-0 top-0 h-[34rem] [--raios-cor:rgb(255_255_255/0.13)] [--raios-y:6rem] [mask-image:radial-gradient(34rem_30rem_at_50%_6rem,#000_35%,transparent)]"
        aria-hidden="true"
      />
      <Confetti />
      <div className="relative mx-auto max-w-3xl px-4 py-8 text-center">
        <PawnIcon pawn={winner.pawn} color={winner.color} className="mx-auto size-32 drop-shadow-lg" title={`Peão de ${winner.name}`} />
        <h1
          className="placa mx-auto mt-2 w-fit px-8 py-3 text-4xl font-extrabold outline-none sm:text-5xl"
          tabIndex={-1}
          data-foco-inicial
        >
          {winner.id === myId ? 'Você venceu!' : `${winner.name} venceu!`}
        </h1>
        <p className="mt-4 text-lg">
          {ENDINGS[result.reason]} {gameDuration(game)} de jogo, {game.turn === 1 ? '1 turno' : `${game.turn} turnos`}.
        </p>

        <div className="sobre-papel mt-6 overflow-hidden rounded-xl border-2 border-tinta bg-papel text-left text-tinta">
          <dl className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-tinta-media">{label}</dt>
                <dd className="dinheiro text-[length:min(1.25rem,6vw)] leading-tight">{value}</dd>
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
                        <span className="flex items-start gap-1 pb-1 text-xs leading-snug font-normal text-tinta-media" data-medalha={player.name}>
                          <Medal className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="font-bold text-tinta">{medals[playerId]!.name}</span>, {medals[playerId]!.why}
                          </span>
                        </span>
                      </td>
                      <td className="dinheiro px-5 text-right align-top leading-[2.75rem] whitespace-nowrap sm:px-2">
                        {player.status === 'ACTIVE' ? formatMoney(netWorth) : player.status === 'BANKRUPT' ? 'Faliu' : 'Saiu'}
                      </td>
                      <td className="dinheiro hidden px-2 text-right align-top leading-[2.75rem] sm:table-cell">{formatMoney(player.stats.rentReceived)}</td>
                      <td className="dinheiro hidden px-2 text-right align-top leading-[2.75rem] sm:table-cell">{formatMoney(player.stats.rentPaid)}</td>
                      <td className="dinheiro hidden px-5 text-right align-top leading-[2.75rem] sm:table-cell">{player.stats.laps}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!isWatching && <NewAchievements key={game.id} />}
          <RoomScore />
          <div className="border-t-2 border-tinta p-5">
            <WorthStory />
          </div>
          {moments.length > 0 && (
            <div className="border-t-2 border-tinta p-5">
              <h2 id="destaques" className="font-extrabold">
                O que marcou a partida
              </h2>
              <ul aria-labelledby="destaques" className="mt-1.5 space-y-1 text-sm leading-snug">
                {moments.map((event) => {
                  const line = describeEvent(event, game);
                  return line && <li key={event.seq}>{line.text}</li>;
                })}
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
          <button type="button" className="botao botao-papel" onClick={() => setIsSharing(true)}>
            <Share2 className="size-4" aria-hidden="true" />
            Compartilhar resultado
          </button>
          <button
            type="button"
            className="botao botao-papel"
            disabled={pending}
            onClick={() => run(async () => openReplay(await fetchReplay(), (isWatching ? watchPath : roomPath)(roomCode)))}
          >
            <Film className="size-4" aria-hidden="true" />
            Rever a partida
          </button>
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
            {isWatching ? 'Parar de assistir' : 'Sair da sala'}
          </button>
        </div>
        {!isWatching && <NoticesOffer />}
        {!isHost && <p className="mt-3 text-sm text-white/85">O anfitrião pode abrir uma nova partida com a mesma mesa.</p>}
        <DonationLine className="mt-4 text-sm leading-snug text-white/85" />
      </div>
      {isSharing && <ShareResult summary={summarize(game, moments)} onClose={() => setIsSharing(false)} />}
    </dialog>
  );
}
