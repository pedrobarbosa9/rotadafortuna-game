import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Tempo para confirmar, e intervalo em que um clique duplo acidental não conta como confirmação. */
const ARMED_MS = 4_000;
const BOUNCE_MS = 350;

interface ConfirmTapProps {
  className: string;
  disabled: boolean;
  onConfirm: () => void;
  children: ReactNode;
}

/**
 * Botão para o que custa dinheiro desfazer (vender, hipotecar) ou não tem volta (seguir sem alguém). O primeiro
 * clique só arma e o segundo executa, sem abrir mais uma janela. Vale também com o mouse: os botões mudam depois
 * de cada jogada, e um destes pode surgir debaixo do cursor de quem ainda está clicando no anterior.
 */
export function ConfirmTap({ className, disabled, onConfirm, children }: ConfirmTapProps) {
  const [armed, setArmed] = useState(false);
  const armedAt = useRef(0);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), ARMED_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  const isArmed = armed && !disabled;
  const press = (): void => {
    if (!armed) {
      armedAt.current = performance.now();
      setArmed(true);
      return;
    }
    if (performance.now() - armedAt.current < BOUNCE_MS) return;
    setArmed(false);
    onConfirm();
  };

  return (
    <button
      type="button"
      className={`${className} ${isArmed ? 'outline-3 outline-offset-2 outline-coral' : ''}`}
      disabled={disabled}
      onClick={press}
      onBlur={() => setArmed(false)}
    >
      {/* As duas camadas dividem o mesmo espaço: o botão não muda de tamanho sob o dedo. */}
      <span className="grid w-full place-items-center">
        <span className={`flex w-full flex-col items-center [grid-area:1/1] ${isArmed ? 'invisible' : ''}`}>{children}</span>
        {isArmed && <span className="[grid-area:1/1]">Confirmar?</span>}
      </span>
    </button>
  );
}
