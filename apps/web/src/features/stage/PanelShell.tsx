import type { ReactNode } from 'react';

export function PanelShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sobre-papel w-full max-w-md rounded-xl border-2 border-tinta bg-papel p-4 text-center text-tinta">
      <h3 className="text-lg leading-tight font-extrabold">{title}</h3>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}
