import { ROOM_RETENTION_DAYS } from '@rota/shared';

/** Fica junto do campo de apelido: é ali que a pessoa entrega o único dado que guardamos. */
export function PrivacyNote({ className = '' }: { className?: string }) {
  return (
    <p className={`text-sm leading-snug text-tinta-media ${className}`}>
      Sem cadastro. Guardamos só os apelidos e o histórico da partida, e apagamos tudo após {ROOM_RETENTION_DAYS} dias sem
      atividade.
    </p>
  );
}
