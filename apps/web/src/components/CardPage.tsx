import type { ReactNode } from 'react';
import { navigate } from '../hooks/useRoute';
import { Logo } from './art/Logo';

/** Página de uma decisão só: a marca, que leva ao início, e um cartão. */
export function CardPage({ children }: { children: ReactNode }) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-ouro p-5 text-tinta">
      <div className="raios absolute inset-0 [--raios-cor:#f9c449]" aria-hidden="true" />
      <div className="relative w-full max-w-md">
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate('/');
          }}
          className="inline-block"
        >
          <Logo className="text-5xl" />
        </a>
        <div className="sobre-papel mt-6 rounded-xl border-2 border-tinta bg-papel p-5">{children}</div>
      </div>
    </main>
  );
}

/** Enquanto a resposta do servidor não chega. */
export function OpeningRoom({ code }: { code: string }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-lg" role="status">
      Abrindo a sala {code}…
    </main>
  );
}
