import { MIN_DECISION_MS } from '@rota/game-engine';
import { formatMoney, type BuildRule, type Ruleset } from '@rota/shared';

const WHERE_TO_BUILD: Record<BuildRule, string> = {
  FULL_GROUP:
    'Na sua vez, com o grupo completo e sem nenhuma hipoteca nele. Os terrenos sobem juntos: um nunca fica mais de um nível à frente do outro.',
  ON_VISIT:
    'Nesta mesa há dois jeitos. Ao parar em um terreno seu sem hipoteca, você pode fazer uma construção nele, mesmo sem o grupo. E, com o grupo completo, constrói em qualquer vez, com os terrenos subindo juntos.',
  ANY_LAND: 'Nesta mesa, na sua vez e em qualquer terreno seu sem hipoteca. Não é preciso ter o grupo, nem subir os terrenos por igual.',
};

const HOUSES = { 3: 'três', 4: 'quatro' } as Record<number, string>;

export type AnswerId = 'aluguel' | 'construir' | 'hipotecar' | 'negociar' | 'detencao' | 'leilao' | 'tempo' | 'meta' | 'encerrar' | 'ausencia';

/** As dúvidas comuns, com os valores da mesa. A janela de regras e a ajuda de cada painel usam os mesmos textos. */
export const answers = ({ economy, auctionOnDecline, buildRule, festival }: Ruleset): Record<AnswerId, { question: string; answer: string }> => ({
  aluguel: {
    question: 'Quanto vou pagar de aluguel?',
    answer: `Toque em qualquer casa do tabuleiro: a escritura mostra todos os valores e marca o que vale agora. Empresas cobram a soma dos dois dados vezes uma taxa, que cresce com o número de empresas do mesmo dono e chega a ${economy.companyMultipliers.at(-1)} vezes com as seis. Título hipotecado não cobra nada.${festival ? ' O título em festa, com bandeirinhas e "2×" no tabuleiro, cobra o dobro.' : ''}`,
  },
  construir: {
    question: 'Quando posso construir?',
    answer: `${WHERE_TO_BUILD[buildRule]} Depois de ${HOUSES[economy.housesPerHotel]} casas vem o hotel. O banco tem ${economy.houseStock} casas e ${economy.hotelStock} hotéis para a mesa toda, e paga ${economy.buildingSalePercent}% do custo a quem vende.`,
  },
  hipotecar: {
    question: 'O que é hipotecar?',
    answer: `O banco adianta ${economy.mortgagePercent}% do preço, e o título para de cobrar aluguel até você devolver esse valor mais ${economy.redeemInterestPercent}%. Só dá para hipotecar um bairro se não houver construções ${buildRule === 'FULL_GROUP' ? 'no grupo' : 'nele'}.`,
  },
  negociar: {
    question: 'Como negociar?',
    answer: `Proponha títulos, dinheiro e cartas de saída a qualquer pessoa, mesmo fora da sua vez. Os dois lados precisam entregar algo. Quer vender? Ponha a placa "Vende-se" na escritura de um título seu: a mesa inteira vê, os bots respondem na vez deles, e você não se compromete com nada. Quem recebe um título hipotecado paga ao banco ${economy.mortgageTransferFeePercent}% do valor da hipoteca.`,
  },
  detencao: {
    question: 'Como sair da detenção?',
    answer: `Pague ${formatMoney(economy.bail)}, use uma carta de saída ou tire uma dupla, com uma tentativa por turno e ${economy.maxJailAttempts} no máximo. Enquanto isso, você continua recebendo aluguel e pode negociar.`,
  },
  leilao: {
    question: 'Como funciona o leilão?',
    answer: `${auctionOnDecline ? 'O' : 'Esta mesa joga sem ele. Nas que têm, o'} título que alguém não quis comprar é disputado por todos, inclusive por quem o recusou. Cada lance garante mais alguns segundos, e sem lances o título continua livre.`,
  },
  tempo: {
    question: 'E a partida com tempo?',
    answer: `Quando o tempo acaba, as dívidas são pagas e vence o maior patrimônio: dinheiro, títulos pelo preço de compra e construções por ${economy.buildingSalePercent}% do que custaram. Título hipotecado vale menos. Cada decisão também tem prazo, e quando ele acaba o jogo conclui o turno sem comprar nada por você.`,
  },
  meta: {
    question: 'E a partida com meta?',
    answer:
      'Vence quem começar a própria vez com o patrimônio combinado, na mesma conta da partida com tempo. Chegar lá não basta: até a próxima vez dessa pessoa, aluguéis, cartas e negócios ainda podem tirá-la da meta. A barra em cada jogador mostra quanto falta, e a bandeira, quem já chegou. Com relógio também, a partida acaba no que vier antes.',
  },
  encerrar: {
    question: 'Dá para parar antes do fim?',
    answer:
      'Sim, se a mesa inteira concordar. No menu, em "Encerrar por acordo", qualquer pessoa propõe, e a partida acaba quando todos aceitarem: vence quem tiver o maior patrimônio, com a mesma conta da partida com tempo. Se alguém preferir continuar, o jogo segue, e uma nova proposta espera uma volta.',
  },
  ausencia: {
    question: 'E se alguém cair ou sumir?',
    answer:
      'O lugar fica guardado, e a pessoa volta pela tela inicial do jogo, no mesmo navegador, ou pelo convite. Depois de alguns minutos de espera, a mesa pode deixar um bot jogar por quem caiu, até a volta, ou seguir sem a pessoa. Aí não tem volta: ela sai da partida.',
  },
});

/** Um lugar da tela que tem o próprio "?". */
export type TopicId = 'tabuleiro' | 'compra' | 'detencao' | 'divida' | 'leilao' | 'negociacao' | 'escritura' | 'gestao' | 'festa';

interface Topic {
  title: string;
  paragraphs: string[];
}

/** Só o que ajuda a decidir ali. Quem quiser o resto abre as regras completas. */
export function topicHelp(topic: TopicId, ruleset: Ruleset, isTimed: boolean): Topic {
  const { economy, auctionOnDecline, buildRule } = ruleset;
  const { aluguel, construir, hipotecar, negociar, detencao, leilao, tempo } = answers(ruleset);
  const least = MIN_DECISION_MS / 1_000;
  switch (topic) {
    case 'tabuleiro':
      return {
        title: 'A mesa e a sua vez',
        paragraphs: [
          'Na sua vez, lance os dados, resolva a casa em que parou e encerre o turno. Uma dupla dá outra jogada, e a terceira seguida leva à detenção.',
          ...(isTimed
            ? [
                `A primeira decisão do turno tem ${economy.decisionMs / 1_000} segundos. As outras usam o que sobrar, com pelo menos ${least}. Se o prazo acabar, o jogo conclui o turno sem comprar nada por você.`,
              ]
            : []),
          'Os peões andam no sentido horário. Toque em qualquer casa para ver o que ela faz.',
          'A cor da faixa é a do grupo do bairro, e a marca do dono aparece em cada título comprado. Um título riscado está hipotecado.',
          `Quem passa ou para no Início recebe ${formatMoney(economy.salary)}.`,
        ],
      };
    case 'compra':
      return {
        title: 'Comprar ou não',
        paragraphs: [
          `Comprando, você passa a cobrar aluguel de quem parar aqui. ${buildRule === 'ANY_LAND' ? 'Nesta mesa, já pode construir nele.' : 'Com todos os bairros da mesma cor, pode construir.'}`,
          auctionOnDecline
            ? 'Recusando, o título vai a leilão na hora, e você também pode dar lances.'
            : 'Recusando, ele continua sem dono, e a próxima pessoa que parar aqui pode comprar.',
          'Se faltar dinheiro, dá para hipotecar ou vender algo antes de decidir. Toque no nome do título para ver a escritura, com todos os aluguéis.',
        ],
      };
    case 'detencao':
      return { title: detencao.question, paragraphs: [detencao.answer] };
    case 'leilao':
      return {
        title: leilao.question,
        paragraphs: [
          leilao.answer,
          `Você só pode oferecer o que tem em caixa. O leilão começa com ${economy.auction.initialMs / 1_000} segundos e acaba sozinho quando ninguém mais pode cobrir o maior lance.`,
          'Toque no nome do título para ver a escritura, com todos os aluguéis.',
        ],
      };
    case 'divida':
      return {
        title: 'Como pagar uma dívida',
        paragraphs: [
          `Venda construções por ${economy.buildingSalePercent}% do que custaram, hipoteque títulos ou negocie até o saldo cobrir o valor. Depois, pague.`,
          '"Resolver por mim" faz isso de uma vez: hipoteca primeiro, só depois vende casas, e para assim que o dinheiro chega. A tela mostra antes o que vai embora.',
          hipotecar.answer,
          'A falência só aparece quando nem vendendo e hipotecando tudo a dívida seria paga.',
        ],
      };
    case 'negociacao':
      return {
        title: negociar.question,
        paragraphs: [
          negociar.answer,
          `A proposta só vale quando a outra pessoa aceitar, e cai sozinha se algo nela mudar antes disso. Bairros ${buildRule === 'FULL_GROUP' ? 'de um grupo ' : ''}com construções não podem ser negociados.`,
          'O jogo não diz se um negócio é bom: compare o que cada um ganha com ele. Em uma proposta recebida, toque no nome de um título para ver a escritura. Entregar a última peça de um grupo costuma valer bem mais do que o preço da escritura, e um título que ajuda a outra pessoa a fechar um grupo convence mais do que dinheiro: a lista mostra quais são.',
        ],
      };
    case 'festa':
      return {
        title: 'A festa da Praça Livre',
        paragraphs: [
          'Quem para na praça leva a festa para um título seu. Enquanto ela estiver lá, quem parar paga o dobro.',
          'Há uma festa por vez, e ela não tem prazo: fica no título até alguém parar na praça e levá-la para outro. Se ele mudar de dono, a festa vai junto.',
          'Um título hipotecado não cobra aluguel, nem em festa.',
        ],
      };
    case 'escritura':
      return { title: 'Como ler a escritura', paragraphs: [aluguel.answer, construir.answer] };
    case 'gestao':
      return { title: 'Cuidar dos seus títulos', paragraphs: [construir.answer, hipotecar.answer, ...(isTimed ? [tempo.answer] : [])] };
  }
}
