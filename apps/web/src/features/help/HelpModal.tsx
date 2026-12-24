import { getTitle } from '@rota/game-engine';
import { formatMoney, type EconomyConfig, type LandTitle } from '@rota/shared';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Buildings } from '../../components/art/Buildings';
import { Modal } from '../../components/Modal';

/** Um bairro de verdade mostra o salto dos aluguéis melhor do que uma explicação. */
const EXAMPLE = getTitle('batel') as LandTitle;
const EXAMPLE_LEVELS = [0, 1, 3, 5] as const;

interface Step {
  title: string;
  text: string;
  showsRents?: true;
}

/** O jogo em cinco passos, na ordem em que cada um passa a importar. */
const steps = (economy: EconomyConfig): Step[] => [
  {
    title: 'Dê a volta no tabuleiro',
    text: `Cada pessoa começa com ${formatMoney(economy.startingCash)} e recebe mais ${formatMoney(economy.salary)} sempre que passa pelo Início.`,
  },
  {
    title: 'Compre onde parar',
    text: 'Parou em um título sem dono? Você pode comprar. Depois disso, quem parar nele paga aluguel a você, e a cobrança é automática.',
  },
  {
    title: 'Complete um grupo',
    text: 'Com todos os bairros da mesma cor, o aluguel dos terrenos vazios dobra e você pode construir. O que falta se consegue negociando.',
  },
  {
    title: 'Construa',
    text: `É o que decide a partida. Veja quanto ${EXAMPLE.name} cobra de quem para nele:`,
    showsRents: true,
  },
  {
    title: 'Cuide do caixa',
    text: 'Se faltar dinheiro, você pode hipotecar, vender construções ou negociar. Só vai à falência quem não conseguiria pagar nem vendendo tudo.',
  },
];

const questions = (economy: EconomyConfig): [question: string, answer: string][] => [
  [
    'Quanto vou pagar de aluguel?',
    `Toque em qualquer casa do tabuleiro: a escritura mostra todos os valores e marca o que vale agora. Empresas cobram a soma dos dois dados vezes uma taxa, que cresce com o número de empresas do mesmo dono e chega a ${economy.companyMultipliers.at(-1)} vezes com as seis. Título hipotecado não cobra nada.`,
  ],
  [
    'Quando posso construir?',
    `Na sua vez, com o grupo completo e sem nenhuma hipoteca nele. Os terrenos sobem juntos: um nunca fica mais de um nível à frente do outro. Depois de quatro casas vem o hotel. O banco tem ${economy.houseStock} casas e ${economy.hotelStock} hotéis para a mesa toda, e paga ${economy.buildingSalePercent}% do custo a quem vende.`,
  ],
  [
    'O que é hipotecar?',
    `O banco adianta ${economy.mortgagePercent}% do preço, e o título para de cobrar aluguel até você devolver esse valor mais ${economy.redeemInterestPercent}%. Só dá para hipotecar um bairro se não houver construções no grupo.`,
  ],
  [
    'Como negociar?',
    `Proponha títulos, dinheiro e cartas de saída a qualquer pessoa, mesmo fora da sua vez. Os dois lados precisam entregar algo. Quem recebe um título hipotecado paga ao banco ${economy.mortgageTransferFeePercent}% do valor da hipoteca.`,
  ],
  [
    'Como sair da detenção?',
    `Pague ${formatMoney(economy.bail)}, use uma carta de saída ou tire uma dupla, com uma tentativa por turno e ${economy.maxJailAttempts} no máximo. Enquanto isso, você continua recebendo aluguel e pode negociar.`,
  ],
  [
    'Como funciona o leilão?',
    'Só existe no modo com leilão. O título que alguém não quis comprar é disputado por todos, inclusive por quem o recusou. Cada lance garante mais alguns segundos, e sem lances o título continua livre.',
  ],
  [
    'E a partida com tempo?',
    `Quando o tempo acaba, as dívidas são pagas e vence o maior patrimônio: dinheiro, títulos pelo preço de compra e construções por ${economy.buildingSalePercent}% do que custaram. Título hipotecado vale menos. Cada decisão também tem prazo, e quando ele acaba o jogo conclui o turno sem comprar nada por você.`,
  ],
  [
    'E se alguém cair ou sumir?',
    'O lugar fica guardado, e a pessoa volta pelo mesmo convite. Depois de alguns minutos de espera, a mesa pode decidir seguir sem ela. Aí não tem volta: a pessoa sai da partida.',
  ],
];

/** Onde a memória de outros jogos do gênero mais engana. */
const differences = (economy: EconomyConfig): string[] => [
  `Parar no Início paga o mesmo que passar por ele: ${formatMoney(economy.salary)}.`,
  'A Praça Livre não tem prêmio acumulado. Impostos e multas vão para o banco.',
  'No modo tradicional, o título que ninguém comprou continua livre, sem leilão.',
  'Uma única hipoteca no grupo já acaba com o aluguel dobrado dos terrenos vazios.',
  'A dupla que tira você da detenção move o peão, mas não dá outra jogada.',
  'Ninguém dá nem empresta dinheiro: toda negociação envolve um título ou uma carta.',
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 border-t-2 border-tinta pt-4">
      <h3 className="text-lg leading-tight font-extrabold">{title}</h3>
      {children}
    </section>
  );
}

function RentLadder() {
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
      {EXAMPLE_LEVELS.map((level) => (
        <div key={level} className="rounded-lg bg-papel-sombra px-2.5 py-1.5">
          <dt className="flex h-9 flex-col justify-between text-sm leading-none text-tinta-media">
            {/* Sem a caixa, as casas ficariam no meio e o hotel à esquerda. */}
            <span className="flex">
              <Buildings level={level} size="0.95rem" />
            </span>
            {level === 0 ? 'Vazio' : level === 5 ? 'Hotel' : level === 1 ? '1 casa' : `${level} casas`}
          </dt>
          <dd className="dinheiro mt-1 text-sm">{formatMoney(EXAMPLE.rents[level]!)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Regras para quem nunca jogou, com os valores desta mesa. A referência completa é o docs/RULEBOOK.md. */
export function HelpModal({ economy, onClose }: { economy: EconomyConfig; onClose: () => void }) {
  return (
    <Modal title="Como jogar" onClose={onClose} width="38rem">
      <div className="px-5 pt-1 pb-6 leading-snug">
        <p className="text-tinta-media">
          Vence a última pessoa que não falir. Na partida com tempo, quem tiver o maior patrimônio no fim.
        </p>
        <ol className="mt-4 space-y-4">
          {steps(economy).map(({ title, text, showsRents }, i) => (
            <li key={title} className="flex gap-3">
              <span className="placa grid size-8 shrink-0 place-items-center font-extrabold" aria-hidden="true">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-extrabold">{title}</h3>
                <p>{text}</p>
                {showsRents && <RentLadder />}
              </div>
            </li>
          ))}
        </ol>

        <Section title="Dúvidas comuns">
          <div className="mt-2 divide-y divide-papel-sombra border-b border-papel-sombra">
            {questions(economy).map(([question, answer]) => (
              <details key={question} className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-1.5 font-bold [&::-webkit-details-marker]:hidden">
                  {question}
                  <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-3">{answer}</p>
              </details>
            ))}
          </div>
        </Section>

        <Section title="Se você já conhece jogos parecidos">
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            {differences(economy).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </Section>
      </div>
    </Modal>
  );
}
