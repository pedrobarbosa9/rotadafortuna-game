import { X } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
  /** Substitui o cabeçalho padrão; o título continua disponível para leitores de tela. */
  header?: ReactNode;
  /** Janela azul, para o que é da mesa e não do jogo (histórico, sala). */
  isTable?: boolean;
  /** Tocar fora não fecha: há um rascunho que se perderia. */
  keepOpen?: boolean;
}

export function Modal({ title, onClose, children, width, header, isTable = false, keepOpen = false }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // O close() precisa rodar antes de o elemento sair da página; só assim o navegador
  // devolve o foco a quem abriu a janela.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`janela ${isTable ? 'janela-mesa' : 'sobre-papel'}`}
      style={width ? ({ '--janela-largura': width } as React.CSSProperties) : undefined}
      aria-label={title}
      onCancel={(event) => {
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
        {header ?? <h2 className="px-5 pt-5 pr-16 text-2xl leading-tight font-extrabold">{title}</h2>}
        {children}
      </div>
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Para ações que não têm volta. */
export function ConfirmModal({ title, text, confirmLabel, cancelLabel, onConfirm, onClose }: ConfirmProps) {
  return (
    <Modal title={title} onClose={onClose} width="26rem">
      <p className="px-5 pt-2 leading-snug text-tinta-media">{text}</p>
      <div className="flex flex-wrap justify-end gap-3 p-5">
        <button type="button" className="botao botao-papel" onClick={onClose}>
          {cancelLabel}
        </button>
        <button type="button" className="botao botao-coral" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
