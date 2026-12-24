import { CircleHelp } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { useGame } from '../../hooks/useGame';
import { HelpModal } from './HelpModal';
import { topicHelp, type TopicId } from './rulesText';

/** O "?" de um painel. Só abre quando alguém toca: a partida nunca é interrompida por uma explicação. */
export function TopicHelp({ topic, className = '' }: { topic: TopicId; className?: string }) {
  const { ruleset, clock } = useGame();
  const [open, setOpen] = useState<'topic' | 'rules' | null>(null);
  const { title, paragraphs } = topicHelp(topic, ruleset, clock !== null);
  const close = (): void => setOpen(null);
  return (
    <>
      <button
        type="button"
        className={`grid size-8 shrink-0 place-items-center rounded-full opacity-80 hover:opacity-100 toque:size-11 ${className}`}
        aria-label={`Ajuda: ${title}`}
        title={title}
        data-ajuda={topic}
        onClick={() => setOpen('topic')}
      >
        <CircleHelp className="size-5" aria-hidden="true" />
      </button>
      {open === 'topic' && (
        <Modal title={title} onClose={close} width="28rem">
          <div className="space-y-3 px-5 pt-2 pb-5 text-left leading-snug font-normal">
            {paragraphs.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <button type="button" className="botao botao-papel botao-compacto" onClick={() => setOpen('rules')}>
              Ver todas as regras
            </button>
          </div>
        </Modal>
      )}
      {open === 'rules' && <HelpModal ruleset={ruleset} onClose={close} />}
    </>
  );
}
