import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import { LiveRegion } from './LiveRegion';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
  /** Substitui o cabeçalho padrão; o título continua disponível para leitores de tela. */
  header?: ReactNode;
  /** O "?" da janela, ao lado do título. */
  help?: ReactNode;
  /** Janela azul, para o que é da mesa e não do jogo (histórico, sala). */
  isTable?: boolean;
  /** Tocar fora não fecha: há um rascunho que se perderia. */
  keepOpen?: boolean;
}

export function Modal({ title, onClose, children, width, header, help, isTable = false, keepOpen = false }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref);

  return (
    <dialog
      ref={ref}
      className={`janela ${isTable ? 'janela-mesa' : 'sobre-papel'}`}
      style={width ? ({ '--janela-largura': width } as React.CSSProperties) : undefined}
      aria-label={title}
      onCancel={(event) => {
        // O React propaga o "cancel" para a janela de fora, e Esc fecharia as duas de uma vez.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !keepOpen) onClose();
      }}
    >
      <div className="relative">
        {/* Altura zero: o botão acompanha a rolagem sem empurrar o conteúdo. */}
        <div className="sticky top-0 z-20 h-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute top-2.5 right-2.5 grid size-11 place-items-center rounded-lg bg-papel text-tinta hover:bg-papel-sombra"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {header ?? (
          <div className="flex items-center gap-1 px-5 pt-5 pr-16">
            <h2 className="text-2xl leading-tight font-extrabold">{title}</h2>
            {help && <span className="-my-2">{help}</span>}
          </div>
        )}
        {children}
      </div>
      <LiveRegion withToasts />
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Só pergunta antes, sem nada a perder: sai do vermelho de perigo. */
  isHarmless?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Para ações que não têm volta. */
export function ConfirmModal({ title, text, confirmLabel, cancelLabel, isHarmless = false, onConfirm, onClose }: ConfirmProps) {
  return (
    <Modal title={title} onClose={onClose} width="26rem">
      <p className="px-5 pt-2 leading-snug text-tinta-media">{text}</p>
      <div className="flex flex-wrap justify-end gap-3 p-5">
        <button type="button" className="botao botao-papel" onClick={onClose}>
          {cancelLabel}
        </button>
        <button type="button" className={`botao ${isHarmless ? 'botao-ouro' : 'botao-coral'}`} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
