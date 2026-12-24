import { ROOM_PASSWORD } from '@rota/shared';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';

interface PasswordFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Senha nova, escolhida agora, ou a que já vale na sala. Muda o que o navegador oferece para preencher. */
  isNew?: boolean;
  /** Texto que explica o campo, para leitores de tela. */
  describedBy?: string;
}

/** Senha da sala. Dá para mostrar o que foi digitado: ela costuma ser ditada, e não há um segundo campo para conferir. */
export function PasswordField({ id, value, onChange, isNew = false, describedBy }: PasswordFieldProps) {
  const [isShown, setIsShown] = useState(false);
  return (
    <div className="relative mt-1.5">
      <input
        id={id}
        type={isShown ? 'text' : 'password'}
        className="campo pr-13"
        value={value}
        maxLength={ROOM_PASSWORD.max}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        autoCapitalize="none"
        spellCheck={false}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="absolute inset-y-0 right-0 grid w-12 place-items-center text-tinta-media hover:text-tinta"
        aria-label="Mostrar senha"
        aria-pressed={isShown}
        aria-controls={id}
        onClick={() => setIsShown((shown) => !shown)}
      >
        {isShown ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
      </button>
    </div>
  );
}
