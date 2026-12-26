import type { ReactNode } from 'react';

interface ChoiceProps {
  label: string;
  /** O que a escolha muda no jogo. */
  effect?: string;
  /** Quatro opções em tela estreita: duas a duas, em vez de sobrar uma sozinha embaixo. */
  isPaired?: boolean;
  children: ReactNode;
}

export function Choice({ label, effect, isPaired = false, children }: ChoiceProps) {
  return (
    <div className="mt-4" role="group" aria-label={label}>
      <p className="mb-1.5 text-sm font-bold">{label}</p>
      <div className={`${isPaired ? 'grid grid-cols-2 sm:flex' : 'flex'} flex-wrap gap-1.5 toque:gap-2`}>{children}</div>
      {effect && <p className="mt-1.5 text-sm leading-snug text-tinta-media">{effect}</p>}
    </div>
  );
}

interface OptionProps {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function Option({ active, disabled, onClick, children }: OptionProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-md border-2 px-3 text-sm font-bold toque:min-h-11 toque:min-w-11 ${
        active ? 'border-tinta bg-tinta text-papel' : 'border-papel-sombra hover:border-tinta disabled:border-papel-sombra disabled:text-tinta-media'
      }`}
    >
      {children}
    </button>
  );
}
