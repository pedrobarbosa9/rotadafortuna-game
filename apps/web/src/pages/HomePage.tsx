import { RULESETS } from '@rota/game-engine';
import { BRAND, NAME_MAX_LENGTH, formatMoney } from '@rota/shared';
import { useState, type FormEvent } from 'react';
import { Logo } from '../components/art/Logo';
import { PrivacyNote } from '../components/PrivacyNote';
import { HelpButton } from '../features/help/HelpButton';
import { PosterBoard } from '../features/home/PosterBoard';
import { useAsync } from '../hooks/useAsync';
import { navigate, roomPath } from '../hooks/useRoute';
import { createRoom, joinRoom } from '../services/client';
import { lastName } from '../services/sessionStorage';
import { toast, useClient } from '../services/store';

const { economy } = RULESETS.tradicional;

const STEPS = [
  {
    title: 'Dê a volta no Brasil',
    text: `Lance os dados, ande pelo tabuleiro e receba ${formatMoney(economy.salary)} a cada passagem pelo Início.`,
  },
  {
    title: 'Monte seus grupos',
    text: 'Compre bairros e empresas. Negocie o que falta para completar uma cor e dobrar o aluguel.',
  },
  {
    title: 'Construa e cobre',
    text: 'Levante casas e hotéis por igual no grupo. Quem parar neles paga a conta.',
  },
  {
    title: 'Seja a última pessoa de pé',
    text: 'Hipoteque, venda e renegocie para não falir. Vence quem sobrar com dinheiro.',
  },
];

export function HomePage() {
  const online = useClient((state) => state.connection === 'online');
  const [name, setName] = useState(lastName);
  const [code, setCode] = useState('');
  const { pending, run } = useAsync();
  const locked = pending || !online;

  const needsName = (): boolean => {
    if (name.trim().length >= 2) return false;
    toast('Escolha um apelido com pelo menos 2 letras.', 'error');
    document.getElementById('apelido')?.focus();
    return true;
  };
  const create = (): void => {
    if (!needsName()) run(async () => navigate(roomPath(await createRoom(name))));
  };
  const join = (event: FormEvent): void => {
    event.preventDefault();
    if (!needsName()) run(async () => navigate(roomPath(await joinRoom(code, name))));
  };

  return (
    <div className="min-h-dvh bg-ouro text-tinta">
      <main className="relative overflow-hidden">
        <div className="absolute top-[4%] left-[58%] hidden w-[min(74vw,66rem)] lg:block xl:left-[46%]">
          <PosterBoard />
        </div>
        <div className="relative mx-auto flex min-h-[min(100dvh,52rem)] max-w-7xl flex-col justify-center px-5 py-6 teclado:py-0 sm:px-10 sm:py-10">
          {/* Com o teclado aberto, o formulário ocupa o lugar da apresentação. */}
          <h1 className="teclado:sr-only">
            <Logo className="text-[clamp(2.6rem,min(11vw,12vh),7.5rem)]" />
          </h1>
          <p className="teclado:hidden mt-4 max-w-md text-lg leading-snug font-semibold sm:mt-6 sm:text-xl">
            {BRAND.tagline} De 2 a 6 pessoas, cada uma no seu aparelho.
          </p>

          <div className="sobre-papel mt-5 w-full sm:mt-7 max-w-md rounded-xl border-2 border-tinta bg-papel p-5">
            <label htmlFor="apelido" className="font-bold">
              Seu apelido
            </label>
            <input
              id="apelido"
              className="campo mt-1.5"
              value={name}
              maxLength={NAME_MAX_LENGTH}
              autoComplete="nickname"
              placeholder="Como a mesa vai chamar você"
              onChange={(event) => setName(event.target.value)}
            />
            <button
              type="button"
              className="botao botao-ouro mt-4 min-h-13 w-full text-lg"
              disabled={locked}
              onClick={create}
            >
              Criar partida
            </button>
            <form onSubmit={join} className="mt-5 border-t-2 border-papel-sombra pt-4">
              <label htmlFor="codigo" className="font-bold">
                Recebeu um convite?
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="codigo"
                  className="campo text-center font-extrabold tracking-[0.2em] uppercase placeholder:tracking-normal placeholder:normal-case"
                  value={code}
                  maxLength={8}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="Código"
                  onChange={(event) => setCode(event.target.value)}
                />
                <button type="submit" className="botao botao-papel shrink-0" disabled={locked || code.trim().length < 6}>
                  Entrar em partida
                </button>
              </div>
            </form>
            <PrivacyNote className="mt-4" />
          </div>
        </div>
      </main>

      <section className="relative border-t-2 border-tinta bg-mesa text-papel">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-10">
          <h2 className="text-2xl font-extrabold">Como jogar</h2>
          <ol className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} className="flex gap-3">
                <span className="placa grid size-9 shrink-0 place-items-center text-lg font-extrabold" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="leading-tight font-bold">{title}</h3>
                  <p className="mt-1 text-sm leading-snug text-nevoa">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <HelpButton economy={economy} className="botao botao-mesa mt-6" label="Ver as regras" />
          <p className="mt-10 text-sm text-nevoa">
            {BRAND.name}, versão {BRAND.version}. Créditos, empresas e personagens são fictícios.
          </p>
        </div>
      </section>
    </div>
  );
}
