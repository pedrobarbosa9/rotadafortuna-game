import { formatMoney, type BoardSpace, type GameView } from '@rota/shared';

/** Explicação das casas que não são títulos, sempre com os valores da partida. */
export function spaceText(space: BoardSpace, { ruleset }: Pick<GameView, 'ruleset'>): string {
  const { economy, festival } = ruleset;
  switch (space.kind) {
    case 'START':
      return `Todos partem daqui. Ao passar ou parar no Início, você recebe ${formatMoney(economy.salary)} do banco.`;
    case 'JAIL':
      return `Quem para aqui com os dados está só de visita. Quem foi detido sai pagando ${formatMoney(economy.bail)}, tirando uma dupla em até ${economy.maxJailAttempts} turnos ou usando uma carta de saída.`;
    case 'FREE':
      return festival
        ? 'É aqui que a festa começa. Quem para na praça a leva para um título seu, e lá o aluguel dobra até alguém levá-la para outro lugar.'
        : 'Sente no banco da praça e respire: aqui não se paga nem se recebe nada.';
    case 'GO_TO_JAIL':
      return 'Vá direto para a detenção. Você não recebe salário pelo caminho, e o turno termina.';
    case 'TAX':
      return `A Receita achou uma divergência. Pague ${formatMoney(economy.taxAmount)} ao banco.`;
    case 'BONUS':
      return `Saiu o seu lote da restituição. Receba ${formatMoney(economy.bonusAmount)} do banco.`;
    case 'EVENT':
      return space.deck === 'OPORTUNIDADE'
        ? 'Tire uma carta de Oportunidade. Quase sempre é uma boa notícia.'
        : 'Tire uma carta de Contratempo. Prepare o bolso.';
    default:
      return '';
  }
}
