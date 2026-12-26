import { getTitle, hotelsOf, rentTable } from '@rota/game-engine';
import { formatMoney, type EconomyConfig, type LandTitle, type Ruleset } from '@rota/shared';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Buildings, buildingLabel } from '../../components/art/Buildings';
import { Modal } from '../../components/Modal';
import { answers } from './rulesText';
import { HintSettings } from './HintSettings';

/** Um bairro de verdade mostra o salto dos aluguéis melhor do que uma explicação. */
const EXAMPLE = getTitle('batel') as LandTitle;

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
    text: `Com todos os bairros da mesma cor, ${economy.monopolyRentMultiplier > 1 ? 'o aluguel dos terrenos vazios dobra e ' : ''}você pode construir. O que falta se consegue negociando.`,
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

/** Onde a memória de outros jogos do gênero mais engana. */
const differences = ({ economy, auctionOnDecline, buildRule, squarePrize, startingTitles, festival }: Ruleset): string[] => [
  ...(startingTitles > 0
    ? [`Nesta mesa, cada pessoa começou com ${startingTitles} títulos sorteados. Quem recebeu os mais baratos ganhou a diferença em dinheiro.`]
    : []),
  ...(festival ? ['Nesta mesa há sempre um grupo em festa, marcado com bandeirinhas e "2×". O aluguel dele dobra por duas rodadas, e então a festa muda de lugar.'] : []),
  `Parar no Início paga o mesmo que passar por ele: ${formatMoney(economy.salary)}.`,
  squarePrize
    ? 'Nesta mesa, impostos, multas de cartas e fianças ficam na Praça Livre. Quem parar ali leva tudo.'
    : 'A Praça Livre não tem prêmio acumulado. Impostos e multas vão para o banco.',
  auctionOnDecline
    ? 'Nesta mesa, o título recusado vai a leilão, e quem recusou também pode dar lances.'
    : 'Nesta mesa, o título que ninguém comprou continua livre, sem leilão.',
  economy.monopolyRentMultiplier > 1
    ? 'Uma única hipoteca no grupo já acaba com o aluguel dobrado dos terrenos vazios.'
    : `Nesta mesa, o grupo completo não dobra o aluguel dos terrenos vazios${buildRule === 'FULL_GROUP' ? ': ele só permite construir' : ''}.`,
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

function RentLadder({ economy }: { economy: EconomyConfig }) {
  const { basic, built } = rentTable(EXAMPLE, economy);
  // Vazio, com uma casa, com três e com hotel: o bastante para ver o salto.
  const steps = [{ level: 0, rent: basic }, ...built.filter(({ level }) => level === 1 || level === 3 || hotelsOf(level))];
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
      {steps.map(({ level, rent }) => (
        <div key={level} className="rounded-lg bg-papel-sombra px-2.5 py-1.5">
          <dt className="flex h-9 flex-col justify-between text-sm leading-none text-tinta-media">
            {/* Sem a caixa, as casas ficariam no meio e o hotel à esquerda. */}
            <span className="flex">
              <Buildings level={level} size="0.95rem" />
            </span>
            {level === 0 ? 'Vazio' : hotelsOf(level) ? 'Hotel' : buildingLabel(level)}
          </dt>
          <dd className="dinheiro mt-1 text-[length:min(0.875rem,4.3vw)]">{formatMoney(rent)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Regras para quem nunca jogou, com os valores desta mesa. A referência completa é o docs/RULEBOOK.md. */
export function HelpModal({ ruleset, onClose }: { ruleset: Ruleset; onClose: () => void }) {
  const { economy } = ruleset;
  return (
    <Modal title="Como jogar" onClose={onClose} width="38rem">
      <div className="px-5 pt-1 pb-6 leading-snug">
        <p className="text-tinta-media">
          Vence a última pessoa que não falir. Na partida com tempo, ou se todos concordarem em encerrar, quem tiver o maior patrimônio no
          fim. Na partida com meta, quem chegar primeiro ao patrimônio combinado.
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
                {showsRents && <RentLadder economy={economy} />}
              </div>
            </li>
          ))}
        </ol>

        <Section title="Dúvidas comuns">
          <div className="mt-2 divide-y divide-papel-sombra border-b border-papel-sombra">
            {Object.values(answers(ruleset)).map(({ question, answer }) => (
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
            {differences(ruleset).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </Section>
        <HintSettings />
      </div>
    </Modal>
  );
}
