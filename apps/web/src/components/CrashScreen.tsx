import { Component, type ReactNode } from 'react';
import { reportCrash } from '../services/crashReport';

/**
 * Última defesa: sem ela, um erro ao desenhar qualquer parte apaga a página inteira e a pessoa fica olhando
 * para o vazio. A conexão e o lugar na mesa continuam valendo; recarregar traz o estado do servidor. Não usa
 * nenhum outro componente, que poderia ser justamente o que quebrou. O React só oferece isto em classe.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { hasCrashed: boolean }> {
  override state = { hasCrashed: false };

  static getDerivedStateFromError(): { hasCrashed: boolean } {
    return { hasCrashed: true };
  }

  override componentDidCatch(error: unknown): void {
    reportCrash(error);
  }

  override render(): ReactNode {
    if (!this.state.hasCrashed) return this.props.children;
    const isInRoom = window.location.pathname.startsWith('/sala/');
    return (
      <main className="grid min-h-dvh place-items-center bg-ouro p-5 text-tinta">
        <div role="alert" className="sobre-papel w-full max-w-md rounded-xl border-2 border-tinta bg-papel p-5">
          <h1 className="text-2xl leading-tight font-extrabold">Esta tela parou de funcionar</h1>
          <p className="mt-2 leading-snug">
            {isInRoom
              ? 'Seu lugar na mesa está guardado e nada do que você fez se perdeu. Recarregue a página para continuar.'
              : 'Recarregue a página para tentar de novo.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="botao botao-ouro" onClick={() => window.location.reload()}>
              Recarregar a página
            </button>
            {isInRoom && (
              <button type="button" className="botao botao-papel" onClick={() => window.location.assign('/')}>
                Ir para o início
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }
}
