import { Flag } from 'lucide-react';
import { ConfirmTap } from '../../components/ConfirmTap';
import { useAsync } from '../../hooks/useAsync';
import { useGame } from '../../hooks/useGame';
import { endBotsMatch } from '../../services/client';

/** Para quem saiu e só vê bots jogando (`onlyBotsRemain`): contar a fortuna deles agora, em vez de assistir até o fim. */
export function EndBotsButton() {
  const { ending } = useGame();
  const { pending, run } = useAsync();
  return (
    <ConfirmTap className="botao botao-ouro botao-compacto" disabled={pending || ending !== null} onConfirm={() => run(endBotsMatch)}>
      <span className="flex items-center gap-1.5">
        <Flag className="size-4" aria-hidden="true" />
        Encerrar e ver o resultado
      </span>
    </ConfirmTap>
  );
}
