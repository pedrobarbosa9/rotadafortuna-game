import type { ReactNode } from 'react';

export function PanelShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sobre-papel max-h-full w-full max-w-md overflow-y-auto overscroll-contain deitado:max-w-xl rounded-xl border-2 border-tinta bg-papel p-3.5 text-center text-tinta mesa:p-4">
      <h3 className="text-lg leading-tight font-extrabold">{title}</h3>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}
