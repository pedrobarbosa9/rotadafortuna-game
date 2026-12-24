import { LoaderCircle, MonitorSmartphone, WifiOff } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { useTopLayer } from '../hooks/useTopLayer';
import { useClient } from '../services/store';

/** Situação da conexão. Vale mais que qualquer janela aberta, então aparece à frente de todas. */
export function ConnectionBanner() {
  const connection = useClient((state) => state.connection);
  const isWaiting = useClient((state) => state.requestsInFlight > 0);
  const isLocal = useClient((state) => state.local !== null);
  if (connection === 'replaced') return <ReplacedNotice />;
  // Replay e lição acontecem neste navegador: a falta do servidor não atrapalha.
  if (isLocal) return null;
  if (connection === 'offline') return <OfflineNotice />;
  return isWaiting ? <WaitingNotice /> : null;
}

function OfflineNotice() {
  const hasSession = useClient((state) => state.session !== null);
  const refusal = useClient((state) => state.refusal);
  const ref = useTopLayer<HTMLDivElement>('offline');
  return (
    <div
      ref={ref}
      popover="manual"
      role="alert"
      className="fixed inset-x-0 top-auto bottom-0 z-50 m-0 flex w-full max-w-none items-center justify-center gap-3 border-0 bg-ouro px-4 py-3 font-bold text-tinta"
    >
      <WifiOff className="size-5 shrink-0" aria-hidden="true" />
      {refusal ??
        (hasSession
        ? 'Sem conexão. Seu lugar está guardado; tentando voltar…'
        : 'Sem conexão com o servidor. Tentando de novo…')}
    </div>
  );
}

/** Só aparece se a resposta demorar: na rede normal ela chega antes do atraso da animação. */
function WaitingNotice() {
  const ref = useTopLayer<HTMLDivElement>('espera');
  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      className="surgir-se-demorar pointer-events-none fixed inset-x-0 top-auto bottom-20 z-50 mx-auto my-0 flex w-fit items-center gap-2 rounded-full border-2 border-tinta bg-papel px-4 py-1.5 text-sm font-bold text-tinta mesa:bottom-4"
    >
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      Aguardando o servidor…
    </div>
  );
}

/** É uma janela de verdade para bloquear as que estavam abertas: nada ali vale mais nesta tela. */
function ReplacedNotice() {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Partida aberta em outro lugar"
      className="m-0 h-dvh max-h-none w-full max-w-none place-items-center border-0 bg-mesa/95 p-6 text-center text-papel open:grid"
      onCancel={(event) => event.preventDefault()}
      // Esc repetido fecha mesmo assim em alguns navegadores; não há o que mostrar por trás.
      onClose={(event) => event.currentTarget.showModal()}
    >
      <div className="max-w-sm">
        <MonitorSmartphone className="mx-auto size-12 text-ouro" aria-hidden="true" />
        <h2 className="mt-4 text-2xl font-extrabold">Sua partida está aberta em outro lugar</h2>
        <p className="mt-2 text-nevoa">Cada jogador usa uma tela por vez. Para jogar por aqui, retome a partida.</p>
        <button type="button" className="botao botao-ouro mt-5" onClick={() => window.location.reload()}>
          Jogar nesta tela
        </button>
      </div>
    </dialog>
  );
}
