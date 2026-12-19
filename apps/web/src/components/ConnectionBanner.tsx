import { MonitorSmartphone, WifiOff } from 'lucide-react';
import { useClient } from '../services/store';

export function ConnectionBanner() {
  const connection = useClient((state) => state.connection);
  const hasSession = useClient((state) => state.session !== null);

  if (connection === 'replaced') {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-mesa/95 p-6 text-center">
        <div className="max-w-sm">
          <MonitorSmartphone className="mx-auto size-12 text-ouro" aria-hidden="true" />
          <h2 className="mt-4 text-2xl font-extrabold">Sua partida está aberta em outro lugar</h2>
          <p className="mt-2 text-nevoa">Cada jogador usa uma tela por vez. Para jogar por aqui, retome a partida.</p>
          <button type="button" className="botao botao-ouro mt-5" onClick={() => window.location.reload()}>
            Jogar nesta tela
          </button>
        </div>
      </div>
    );
  }
  if (connection !== 'offline') return null;
  return (
    <div role="alert" className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-3 bg-ouro px-4 py-3 font-bold text-tinta">
      <WifiOff className="size-5 shrink-0" aria-hidden="true" />
      {hasSession ? 'Sem conexão. Seu lugar está guardado; tentando voltar…' : 'Sem conexão com o servidor. Tentando de novo…'}
    </div>
  );
}
