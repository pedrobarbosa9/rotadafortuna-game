import { MIN_PLAYERS, type BotLevel, type RoomPlayerView, type RoomView } from '@rota/shared';
import { Bot, Check, Copy, Crown, Lock, LogOut, QrCode, Share2, Trophy, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { ConfirmTap } from '../components/ConfirmTap';
import { Logo } from '../components/art/Logo';
import { PawnIcon } from '../components/art/PawnIcon';
import { PLAYER_HEX } from '../components/art/palette';
import { winsText } from '../features/endgame/score';
import { ColorNotice } from '../features/lobby/ColorNotice';
import { InviteQr } from '../features/lobby/InviteQr';
import { PieceEditor } from '../features/lobby/PieceEditor';
import { RoomOptions } from '../features/lobby/RoomOptions';
import { TableRulesCard } from '../features/lobby/TableRulesCard';
import { botLabel } from '../features/players/botText';
import { MuteButton } from '../features/preferences/MuteButton';
import { useAsync } from '../hooks/useAsync';
import { navigate } from '../hooks/useRoute';
import { addBot, kickPlayer, leaveRoom, removeAbsent, startGame, updatePlayer } from '../services/client';
import { canSendInvite, copyInvite, sendInvite } from '../services/share';

export function LobbyPage({ room, myId }: { room: RoomView; myId: string }) {
  const { pending, run } = useAsync();
  const [isShowingQr, setIsShowingQr] = useState(false);
  const me = room.players.find((player) => player.id === myId);
  if (!me) return null;

  const isHost = room.hostId === myId;
  const others = room.players.filter((player) => player.id !== myId);
  const waitingFor = others.filter((player) => !player.ready);
  const missing = MIN_PLAYERS - room.players.length;
  const vacancies = Math.max(0, room.settings.maxPlayers - room.players.length);

  return (
    <main className="mx-auto max-w-6xl px-4 pt-4 sm:px-8 sm:py-6">
      <header className="flex items-center justify-between gap-4">
        <Logo className="text-[1.7rem] sm:text-5xl" />
        <div className="flex items-center gap-2">
          <MuteButton className="botao botao-mesa botao-compacto" />
          <button
            type="button"
            className="botao botao-mesa botao-compacto"
            disabled={pending}
            onClick={() =>
              run(async () => {
                await leaveRoom();
                navigate('/');
              })
            }
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sair da sala
          </button>
        </div>
      </header>

      <ColorNotice />

      {/* Em coluna única, os blocos são irmãos: assim o de iniciar pode ficar preso ao rodapé. */}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 sm:mt-6 sm:gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="contents lg:block lg:space-y-5">
          <section className="rounded-xl bg-ouro p-4 text-tinta sm:p-5">
            <h1 className="font-bold">Código para convidar</h1>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <p className="text-4xl font-extrabold tracking-[0.1em] sm:text-5xl sm:tracking-[0.12em]" data-codigo={room.code}>
                {room.code}
              </p>
              <div className="flex flex-wrap gap-2">
                {canSendInvite() && (
                  <button type="button" className="botao botao-papel flex-auto" onClick={() => void sendInvite(room.code)}>
                    <Share2 className="size-4" aria-hidden="true" />
                    Enviar convite
                  </button>
                )}
                <button type="button" className="botao botao-papel" onClick={() => void copyInvite(room.code)}>
                  <Copy className="size-4" aria-hidden="true" />
                  Copiar convite
                </button>
                <button type="button" className="botao botao-papel" onClick={() => setIsShowingQr(true)}>
                  <QrCode className="size-4" aria-hidden="true" />
                  QR Code
                </button>
              </div>
            </div>
            {room.hasPassword && (
              <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold">
                <Lock className="size-4 shrink-0" aria-hidden="true" />
                Quem entrar também precisa da senha.
              </p>
            )}
            {isShowingQr && <InviteQr code={room.code} onClose={() => setIsShowingQr(false)} />}
          </section>

          <section aria-label="Participantes">
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {room.players.map((player) => (
                <Seat
                  key={player.id}
                  player={player}
                  isHost={player.id === room.hostId}
                  isMe={player.id === myId}
                  canRemove={isHost && player.id !== myId}
                  botLevel={room.settings.botLevel}
                />
              ))}
              {vacancies > 0 && (
                <li className="rounded-xl border-2 border-dashed border-mesa-linha py-2 text-center text-nevoa sm:col-span-full">
                  {vacancies === 1 ? '1 lugar livre' : `${vacancies} lugares livres`}
                </li>
              )}
            </ul>
            {isHost && vacancies > 0 && (
              <button type="button" className="botao botao-mesa mt-2.5 w-full" disabled={pending} onClick={() => run(addBot)}>
                <Bot className="size-5" aria-hidden="true" />
                Adicionar um bot
              </button>
            )}
          </section>

          <section className="sticky bottom-0 z-10 order-last -mx-4 border-t-2 border-mesa-linha bg-mesa-alta px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:mx-0 sm:rounded-xl sm:border-0 sm:p-5 lg:static deitado:max-lg:flex deitado:max-lg:items-center deitado:max-lg:gap-4 deitado:max-lg:py-2.5">
            {isHost ? (
              <>
                <StartButton asksFirst={waitingFor.length > 0} disabled={pending || missing > 0} onStart={() => run(startGame)} />
                <p className="mt-2 text-center text-sm leading-snug text-nevoa sm:mt-3 deitado:max-lg:order-first deitado:max-lg:mt-0 deitado:max-lg:flex-1 deitado:max-lg:text-left" role="status">
                  {missing > 0
                    ? 'Convide pelo menos mais uma pessoa, ou adicione um bot, para começar.'
                    : waitingFor.length > 0
                      ? `Ainda sem confirmar: ${new Intl.ListFormat('pt-BR').format(waitingFor.map((player) => player.name))}. Você pode iniciar mesmo assim.`
                      : 'Todo mundo pronto.'}
                </p>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={me.ready}
                  className={`botao ${WIDE} ${me.ready ? 'botao-esmeralda' : 'botao-ouro'}`}
                  disabled={pending}
                  onClick={() => run(() => updatePlayer({ ready: !me.ready }))}
                >
                  {me.ready && <Check className="size-5" aria-hidden="true" />}
                  {me.ready ? 'Pronto para jogar' : 'Estou pronto'}
                </button>
                <p className="mt-2 text-center text-sm text-nevoa sm:mt-3 deitado:max-lg:order-first deitado:max-lg:mt-0 deitado:max-lg:flex-1 deitado:max-lg:text-left" role="status">
                  {me.ready ? 'Aguardando o anfitrião iniciar.' : 'Confira as regras da mesa antes de confirmar.'}
                </p>
              </>
            )}
          </section>

          {/* No computador, embaixo do botão, onde sobra lugar. No celular, depois das regras do jogo, que pesam mais. */}
          {isHost && (
            <div className="order-1">
              <RoomOptions
                settings={room.settings}
                hasPassword={room.hasPassword}
                playerCount={room.players.length}
                hasBots={room.players.some((player) => player.isBot)}
                code={room.code}
                spectators={room.spectators}
              />
            </div>
          )}
        </div>

        <div className="space-y-4 sm:space-y-5">
          <PieceEditor key={me.name} me={me} others={others} />
          <TableRulesCard settings={room.settings} isHost={isHost} code={room.code} spectators={room.spectators} />
        </div>
      </div>
    </main>
  );
}

/** Em um celular deitado, o rodapé fixo tomaria quase metade da tela: o botão divide a linha com o recado. */
const WIDE = 'min-h-13 w-full text-lg deitado:max-lg:w-auto deitado:max-lg:min-w-56';

interface StartButtonProps {
  asksFirst: boolean;
  disabled: boolean;
  onStart: () => void;
}

/** Depois de iniciada, a partida não aceita mais ninguém: com alguém ainda se arrumando, pede um segundo clique. */
function StartButton({ asksFirst, disabled, onStart }: StartButtonProps) {
  const className = `botao botao-ouro ${WIDE}`;
  if (asksFirst) {
    return (
      <ConfirmTap className={className} disabled={disabled} onConfirm={onStart}>
        Iniciar partida
      </ConfirmTap>
    );
  }
  return (
    <button type="button" className={className} disabled={disabled} onClick={onStart}>
      Iniciar partida
    </button>
  );
}

interface SeatProps {
  player: RoomPlayerView;
  isHost: boolean;
  isMe: boolean;
  canRemove: boolean;
  botLevel: BotLevel;
}

function Seat({ player, isHost, isMe, canRemove, botLevel }: SeatProps) {
  const { pending, run } = useAsync();
  const status = player.isBot ? botLabel(player.name, botLevel) : !player.connected ? 'Sem conexão' : isHost ? 'Anfitrião' : player.ready ? 'Pronto' : 'Escolhendo';
  return (
    <li
      className="sobre-papel flex min-h-20 items-center gap-3 rounded-xl bg-papel py-2 pr-4 pl-3 text-tinta sm:gap-2.5 sm:pr-3"
      style={{ boxShadow: `inset 8px 0 0 ${PLAYER_HEX[player.color]}` }}
      data-participante={player.name}
    >
      <PawnIcon pawn={player.pawn} color={player.color} className="ml-1.5 size-14 shrink-0 sm:size-12" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg leading-tight font-extrabold">
          {player.name}
          {isMe && <span className="ml-1.5 text-sm font-semibold text-tinta-media">você</span>}
        </p>
        <p className="flex items-center gap-1 text-sm font-semibold text-tinta-media">
          {!player.connected && <WifiOff className="size-4 text-coral" aria-hidden="true" />}
          {player.connected && isHost && <Crown className="size-4 text-ouro-fundo" aria-hidden="true" />}
          {player.isBot && <Bot className="size-4 shrink-0" aria-hidden="true" />}
          {player.connected && !isHost && !player.isBot && player.ready && <Check className="size-4 text-esmeralda" strokeWidth={3} aria-hidden="true" />}
          {status}
          {player.wins > 0 && (
            <span className="ml-1.5 flex items-center gap-1">
              <Trophy className="size-4 text-ouro-fundo" aria-hidden="true" />
              {winsText(player.wins)}
            </span>
          )}
        </p>
      </div>
      {canRemove && player.connected && (
        <ConfirmTap className="botao botao-papel botao-compacto" disabled={pending} onConfirm={() => run(() => kickPlayer(player.id))}>
          {/* Em duas colunas, a palavra não deixava lugar para o nome de quem ocupa a vaga. */}
          <X className="hidden size-4 sm:block" aria-hidden="true" />
          <span className="sm:sr-only">
            Remover<span className="sr-only"> {player.name}</span>
          </span>
        </ConfirmTap>
      )}
      {canRemove && !player.connected && (
        <button
          type="button"
          className="botao botao-papel botao-compacto"
          disabled={pending}
          onClick={() => run(() => removeAbsent(player.id))}
        >
          Liberar vaga
        </button>
      )}
    </li>
  );
}
