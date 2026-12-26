import { getTurnActions } from '@rota/game-engine';
import { Copy, Download, Expand, Eye, Flag, LogOut, ScrollText, Settings, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ConfirmModal, Modal } from '../../components/Modal';
import { useAsync } from '../../hooks/useAsync';
import { useGame, useMe, useMyId } from '../../hooks/useGame';
import { navigate } from '../../hooks/useRoute';
import { act, leaveRoom } from '../../services/client';
import { copyInvite, copyWatchLink } from '../../services/share';
import { toast, useClient } from '../../services/store';
import { standingText } from '../ending/ending';
import { HelpModal } from '../help/HelpModal';
import { MuteButton } from '../preferences/MuteButton';
import { PreferencesModal } from '../preferences/PreferencesModal';
import { returnPath, saveReplayFile } from '../replay/player';
import { BankStock } from './Standing';

/** Como sair de uma mesa em que não se tem lugar: não há o que confirmar. */
export function useWayOut(): { label: string; to: string } | null {
  const local = useClient((state) => state.local);
  const isWatching = useClient((state) => state.watching !== null);
  if (local?.kind === 'lesson') return { label: 'Sair da lição', to: '/' };
  if (local) return { label: 'Sair do replay', to: returnPath() };
  return isWatching ? { label: 'Parar de assistir', to: '/' } : null;
}

interface TableMenuProps {
  onClose: () => void;
  /** O que no celular só cabe aqui: a situação de cada um e o que espera resposta. */
  children?: ReactNode;
  /** No computador, a proposta de fim aparece ao lado do tabuleiro, e o menu sai da frente. */
  closesOnPropose?: boolean;
}

/**
 * Tudo o que não é jogada: convite, regras, preferências e saída. Fora daqui a mesa mostra só o que muda durante a
 * partida. O que se escolhe toma o lugar do menu, e ao fechar a pessoa volta direto para o tabuleiro.
 */
export function TableMenu({ onClose, children, closesOnPropose = false }: TableMenuProps) {
  const game = useGame();
  const me = useMe();
  const myId = useMyId();
  const { ruleset } = game;
  const isLocal = useClient((state) => state.local !== null);
  const isReplay = useClient((state) => state.local?.kind === 'replay');
  const wayOut = useWayOut();
  const [view, setView] = useState<'menu' | 'rules' | 'preferences' | 'end' | 'leave'>('menu');
  const { pending, run } = useAsync();

  const isPlaying = me?.status === 'ACTIVE' && game.phase !== 'GAME_OVER';
  const canAskToEnd = isPlaying && !isLocal && !game.ending;
  // Outra pessoa propôs antes: a pergunta sai da frente do que ela tem a responder, e não volta sozinha depois.
  const isLate = view === 'end' && !canAskToEnd;
  useEffect(() => {
    if (isLate) onClose();
  }, [isLate, onClose]);
  const leave = (): void =>
    run(async () => {
      await leaveRoom();
      navigate('/');
    });

  if (isLate) return null;
  if (view === 'rules') return <HelpModal ruleset={ruleset} onClose={onClose} />;
  if (view === 'preferences') return <PreferencesModal onClose={onClose} />;
  if (view === 'end') {
    return (
      <ConfirmModal
        title="Propor o fim da partida?"
        text={`Se a mesa inteira concordar, a partida acaba na hora e vence quem tem o maior patrimônio. ${standingText(game, myId)}`}
        confirmLabel="Propor à mesa"
        cancelLabel="Continuar jogando"
        isHarmless
        onClose={onClose}
        onConfirm={() => {
          run(() => act({ type: 'PROPOSE_END' }));
          if (closesOnPropose) onClose();
          else setView('menu');
        }}
      />
    );
  }
  if (view === 'leave') {
    return (
      <ConfirmModal
        title="Abandonar a partida?"
        text="Seus títulos voltam ao banco e você não poderá retornar. Para só fazer uma pausa, feche a aba: seu lugar fica guardado."
        confirmLabel="Abandonar"
        cancelLabel="Continuar jogando"
        onClose={onClose}
        onConfirm={() => {
          onClose();
          leave();
        }}
      />
    );
  }

  const proposeEnd = canAskToEnd ? getTurnActions(game, myId).proposeEnd : null;
  return (
    <Modal title="Menu" onClose={onClose} width="26rem" isTable>
      <div className="space-y-4 px-5 pt-3 pb-5">
        {children}
        {!isLocal && <Invite />}
        <ul className="-mx-3">
          <MenuItem icon={ScrollText} label={`Partida ${ruleset.name.toLowerCase()}. Ver as regras`} onClick={() => setView('rules')} />
          <MenuItem icon={Settings} label="Preferências" onClick={() => setView('preferences')} />
          {document.fullscreenEnabled && <MenuItem icon={Expand} label="Tela cheia" onClick={toggleFullscreen} />}
          {isReplay && (
            <MenuItem
              icon={Download}
              label="Salvar arquivo"
              note="Leva os apelidos da mesa. Para rever depois, abra-o em “Rever uma partida”."
              onClick={saveReplayFile}
            />
          )}
          {proposeEnd && (
            <MenuItem
              icon={Flag}
              label="Encerrar por acordo"
              note={proposeEnd.reason ?? undefined}
              disabled={!proposeEnd.allowed || pending}
              onClick={() => setView('end')}
            />
          )}
          {wayOut ? (
            <MenuItem icon={LogOut} label={wayOut.label} onClick={() => navigate(wayOut.to)} />
          ) : (
            <MenuItem icon={LogOut} label={isPlaying ? 'Abandonar' : 'Sair'} disabled={pending} onClick={isPlaying ? () => setView('leave') : leave} />
          )}
        </ul>
        <BankStock className="border-t-2 border-mesa-linha pt-3" />
      </div>
    </Modal>
  );
}

interface MenuItemProps {
  icon: LucideIcon;
  label: string;
  note?: string | undefined;
  disabled?: boolean;
  onClick: () => void;
}

function MenuItem({ icon: Icon, label, note, disabled = false, onClick }: MenuItemProps) {
  // A explicação é lida depois do nome, e não como parte dele.
  const id = useId();
  return (
    <li>
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left leading-snug font-semibold hover:bg-mesa-alta disabled:text-nevoa disabled:hover:bg-transparent"
        disabled={disabled}
        aria-labelledby={`${id}-nome`}
        aria-describedby={note ? `${id}-nota` : undefined}
        onClick={onClick}
      >
        <Icon className="size-5 shrink-0 text-nevoa" aria-hidden="true" />
        <span>
          <span id={`${id}-nome`}>{label}</span>
          {note && (
            <span id={`${id}-nota`} className="block text-sm font-normal text-nevoa">
              {note}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Que sala é esta e como chamar alguém para ela. */
function Invite() {
  const room = useClient((state) => state.room);
  const isWatching = useClient((state) => state.watching !== null);
  if (!room) return null;
  const { code, spectators, settings } = room;
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm leading-tight text-nevoa">
          Sala
          <span className="block text-xl font-extrabold tracking-wide text-papel">{code}</span>
        </p>
        <span className="flex items-center gap-2">
          <button type="button" className="botao botao-mesa botao-compacto" onClick={() => void (isWatching ? copyWatchLink(code) : copyInvite(code))}>
            <Copy className="size-4" aria-hidden="true" />
            Copiar link
          </button>
          {/* No computador ele está sempre à vista, ao lado do menu. */}
          <MuteButton className="botao botao-mesa botao-compacto mesa:hidden" />
        </span>
      </div>
      {settings.allowsSpectators && !isWatching && (
        <button
          type="button"
          className="-mx-1 mt-1 flex min-h-9 items-center gap-2 rounded px-1 text-sm font-semibold text-nevoa toque:min-h-11 hover:text-papel"
          onClick={() => void copyWatchLink(code)}
        >
          <Eye className="size-4" aria-hidden="true" />
          {spectators === 0 ? 'Convidar para assistir' : `${audienceText(spectators)}. Copiar link para assistir`}
        </button>
      )}
    </div>
  );
}

export const audienceText = (count: number): string => (count === 1 ? '1 pessoa assistindo' : `${count} pessoas assistindo`);

/** Sem a barra do navegador o tabuleiro cresce, sobretudo com o celular deitado. */
export function toggleFullscreen(): void {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  change.catch(() => toast('Este navegador não permitiu a tela cheia.', 'error'));
}
