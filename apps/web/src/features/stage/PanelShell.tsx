import type { ReactNode } from 'react';
import { TopicHelp } from '../help/TopicHelp';
import type { TopicId } from '../help/rulesText';

export function PanelShell({ title, help, children }: { title: ReactNode; help: TopicId; children: ReactNode }) {
  return (
    <section className="sobre-papel max-h-full w-full max-w-md overflow-y-auto overscroll-contain deitado:max-w-xl rounded-xl border-2 border-tinta bg-papel p-3.5 text-center text-tinta mesa:p-4">
      {/* O título fica no centro da caixa: o vão da esquerda tem a largura do botão. */}
      <div className="grid grid-cols-[2rem_1fr_2rem] items-center toque:-my-2 toque:grid-cols-[2.75rem_1fr_2.75rem]">
        <h3 className="col-start-2 text-lg leading-tight font-extrabold">{title}</h3>
        <TopicHelp topic={help} />
      </div>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}
