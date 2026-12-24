import { ROOM_PASSWORD } from '@rota/shared';
import { Lock, LockOpen } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PasswordField } from '../../components/PasswordField';
import { useAsync } from '../../hooks/useAsync';
import { updatePassword } from '../../services/client';
import { toast } from '../../services/store';

/** Todos veem se a sala tem senha. Só o anfitrião a põe, troca ou tira, e isso não mexe com quem já entrou. */
export function PasswordEditor({ hasPassword, isHost }: { hasPassword: boolean; isHost: boolean }) {
  const { pending, run } = useAsync();
  const [isEditing, setIsEditing] = useState(false);
  const [password, setPassword] = useState('');
  const Icon = hasPassword ? Lock : LockOpen;

  const close = (): void => {
    setIsEditing(false);
    setPassword('');
  };
  const save = (event: FormEvent): void => {
    event.preventDefault();
    run(async () => {
      await updatePassword(password);
      close();
      toast('Senha guardada. Quem já está na sala continua; quem for entrar vai precisar dela.', 'success');
    });
  };
  const remove = (): void =>
    run(async () => {
      await updatePassword(null);
      close();
    });

  return (
    <section className="sobre-papel rounded-xl bg-papel p-5 text-tinta" aria-label="Senha da sala">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="flex items-center gap-2 leading-snug font-bold">
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          {hasPassword ? 'Sala com senha' : 'Sala sem senha: basta o código'}
        </p>
        {isHost && !isEditing && (
          <div className="flex gap-2">
            <button type="button" className="botao botao-papel botao-compacto" disabled={pending} onClick={() => setIsEditing(true)}>
              {hasPassword ? 'Trocar senha' : 'Pôr senha'}
            </button>
            {hasPassword && (
              <button type="button" className="botao botao-papel botao-compacto" disabled={pending} onClick={remove}>
                Tirar senha
              </button>
            )}
          </div>
        )}
      </div>
      {isHost && isEditing && (
        <form onSubmit={save} className="mt-3">
          <label htmlFor="senha-lobby" className="text-sm font-bold">
            Senha nova
          </label>
          <PasswordField id="senha-lobby" value={password} onChange={setPassword} isNew describedBy="senha-lobby-ajuda" />
          <p id="senha-lobby-ajuda" className="mt-1.5 text-sm leading-snug text-tinta-media">
            Pelo menos {ROOM_PASSWORD.min} caracteres. Ela não aparece de novo depois: conte aos convidados junto com o código.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="submit" className="botao botao-ouro" disabled={pending || password.length < ROOM_PASSWORD.min}>
              Guardar senha
            </button>
            <button type="button" className="botao botao-papel" disabled={pending} onClick={close}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
