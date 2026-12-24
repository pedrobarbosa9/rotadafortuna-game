import type { EconomyConfig } from '@rota/shared';
import { CircleHelp } from 'lucide-react';
import { useState } from 'react';
import { HelpModal } from './HelpModal';

interface HelpButtonProps {
  economy: EconomyConfig;
  className: string;
  label?: string;
  /** Nome completo, quando o rótulo não diz sozinho o que o botão faz. */
  description?: string;
}

/** Abre as regras por cima de onde a pessoa está, sem tirá-la da mesa. */
export function HelpButton({ economy, className, label = 'Como jogar', description }: HelpButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label={description} title={description} onClick={() => setIsOpen(true)}>
        <CircleHelp className="size-4" aria-hidden="true" />
        {label}
      </button>
      {isOpen && <HelpModal economy={economy} onClose={() => setIsOpen(false)} />}
    </>
  );
}
