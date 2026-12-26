import { getTitle } from '@rota/game-engine';
import type { PropertyId } from '@rota/shared';
import type { ReactNode } from 'react';
import { MotifFill } from '../../components/art/Motif';
import { TopicHelp } from '../help/TopicHelp';
import type { TopicId } from '../help/rulesText';

interface PanelShellProps {
  title: ReactNode;
  help: TopicId;
  /** O título em jogo: o painel leva a faixa dele, como na escritura. */
  propertyId?: PropertyId;
  children: ReactNode;
}

export function PanelShell({ title, help, propertyId, children }: PanelShellProps) {
  return (
    <section className="sobre-papel max-h-full w-full max-w-md overflow-y-auto overscroll-contain deitado:max-w-xl rounded-xl border-2 border-tinta bg-papel p-3.5 text-center text-tinta mesa:p-4">
      {propertyId && <Band propertyId={propertyId} />}
      {/* O título fica no centro da caixa: o vão da esquerda tem a largura do botão. */}
      <div className="grid grid-cols-[2rem_1fr_2rem] items-center toque:-my-2 toque:grid-cols-[2.75rem_1fr_2.75rem]">
        <h3 className="col-start-2 text-lg leading-tight font-extrabold">{title}</h3>
        <TopicHelp topic={help} />
      </div>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

function Band({ propertyId }: { propertyId: PropertyId }) {
  const title = getTitle(propertyId);
  return (
    <div className="relative -mx-3.5 -mt-3.5 mb-2.5 h-3 bg-tinta mesa:-mx-4 mesa:-mt-4 mesa:h-5" aria-hidden="true">
      {title.kind === 'LAND' && <MotifFill groupId={title.groupId} />}
    </div>
  );
}
