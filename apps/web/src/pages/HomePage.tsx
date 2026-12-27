import { CLASSIC, DEFAULT_SETTINGS, createRuleset } from '@rota/game-engine';
import { BRAND, FAST_BOT_DELAY_MS, NAME_MAX_LENGTH, ROOM_PASSWORD, formatMoney } from '@rota/shared';
import { Bot, Film, GraduationCap } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Logo } from '../components/art/Logo';
import { DonationCorner } from '../components/Donation';
import { PasswordField } from '../components/PasswordField';
import { PrivacyNote } from '../components/PrivacyNote';
import { HelpButton } from '../features/help/HelpButton';
import { PreferencesButton } from '../features/preferences/PreferencesButton';
import { RecordButton } from '../features/record/RecordButton';
import { PosterBoard } from '../features/home/PosterBoard';
import { RulesPicker } from '../features/home/RulesPicker';
import { SavedRooms } from '../features/home/SavedRooms';
import { useAsync } from '../hooks/useAsync';
import { LESSON_PATH, REPLAY_PATH, navigate, roomPath } from '../hooks/useRoute';
import { RequestError, addBot, createRoom, joinRoom, startGame } from '../services/client';
import { getPreferences } from '../services/preferences';
import { lastName } from '../services/sessionStorage';
import { toast, useClient } from '../services/store';

const CLASSIC_RULESET = createRuleset(CLASSIC.rules);
const { economy } = CLASSIC_RULESET;

/** Mesa de quatro: negociação e disputa por grupos, sem a espera de uma volta de seis. */
const SOLO_BOTS = 3;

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
  const [hasPassword, setHasPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const { pending, run } = useAsync();
  const locked = pending || !online;

  const needsName = (): boolean => {
    if (name.trim().length >= 2) return false;
    toast('Escolha um apelido com pelo menos 2 letras.', 'error');
    document.getElementById('apelido')?.focus();
    return true;
  };
  const needsPassword = (): boolean => {
    if (!hasPassword || password.length >= ROOM_PASSWORD.min) return false;
    toast(`Escolha uma senha com pelo menos ${ROOM_PASSWORD.min} caracteres, ou desmarque a opção.`, 'error');
    document.getElementById('senha-nova')?.focus();
    return true;
  };
  const options = (): Parameters<typeof createRoom>[0] => ({ name, settings, ...(hasPassword ? { password } : {}) });
  const create = (event: FormEvent): void => {
    event.preventDefault();
    if (needsName() || needsPassword()) return;
    run(async () => navigate(roomPath(await createRoom(options()))));
  };
  /** O mesmo que criar a sala, somar os bots e iniciar, em um clique. Quem prefere animações rápidas quer bots rápidos. */
  const playSolo = (): void => {
    if (needsName() || needsPassword()) return;
    run(async () => {
      const base = options();
      const code = await createRoom(getPreferences().fastMotion ? { ...base, settings: { ...settings, botDelayMs: FAST_BOT_DELAY_MS } } : base);
      try {
        for (let i = 0; i < SOLO_BOTS; i++) await addBot();
        await startGame();
      } finally {
        // Se algo falhar no caminho, a sala já existe: o lobby mostra até onde chegou.
        navigate(roomPath(code));
      }
    });
  };
  const join = (event: FormEvent): void => {
    event.preventDefault();
    if (needsName()) return;
    run(async () => {
      try {
        navigate(roomPath(await joinRoom({ code, name })));
      } catch (error) {
        // A página da sala é a que tem o campo da senha.
        if (!(error instanceof RequestError) || error.code !== 'PASSWORD_REQUIRED') throw error;
        navigate(roomPath(code.toUpperCase().replace(/[^A-Z0-9]/g, '')));
      }
    });
  };

  return (
    <div className="min-h-dvh bg-ouro text-tinta">
      <main className="relative overflow-hidden">
        <div className="raios absolute inset-0 [--raios-cor:#f9c449] [--raios-x:72%] [--raios-y:58%]" aria-hidden="true" />
        <div className="absolute top-[4%] left-[58%] hidden w-[min(74vw,66rem)] lg:block xl:left-[46%]">
          <PosterBoard />
        </div>
        <div className="relative mx-auto flex min-h-[min(100dvh,52rem)] max-w-7xl flex-col justify-center px-5 py-6 teclado:py-0 sm:px-10 sm:py-10">
          <DonationCorner className="absolute top-5 right-5 teclado:hidden sm:top-7 sm:right-10" />
          {/* Com o teclado aberto, o formulário ocupa o lugar da apresentação. */}
          <h1 className="teclado:sr-only">
            <Logo className="text-[clamp(2.6rem,min(11vw,8.5vh),6.5rem)]" />
          </h1>
          <p className="teclado:hidden mt-4 max-w-md text-lg leading-snug font-semibold sm:mt-6 sm:text-xl">
            {BRAND.tagline} De 2 a 6 pessoas, cada uma no seu aparelho.
          </p>

          <div className="sobre-papel mt-5 w-full sm:mt-7 max-w-md rounded-xl border-2 border-tinta bg-papel p-5">
            <SavedRooms />
            <form onSubmit={create}>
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
              <RulesPicker settings={settings} onChange={setSettings} />
              <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 font-semibold">
                <input
                  type="checkbox"
                  className="size-5 accent-tinta"
                  checked={hasPassword}
                  onChange={(event) => setHasPassword(event.target.checked)}
                />
                Exigir senha para entrar
              </label>
              {hasPassword && (
                <div className="mb-1">
                  <label htmlFor="senha-nova" className="text-sm font-bold">
                    Senha da sala
                  </label>
                  <PasswordField id="senha-nova" value={password} onChange={setPassword} isNew describedBy="senha-nova-ajuda" />
                  <p id="senha-nova-ajuda" className="mt-1.5 text-sm leading-snug text-tinta-media">
                    Vale junto com o código. Conte a senha só a quem você convidar.
                  </p>
                </div>
              )}
              {/* Lado a lado onde couber: em um notebook, um embaixo do outro tiraria o campo do convite da primeira tela. */}
              <div className="mt-2 flex flex-wrap gap-3">
                <button type="submit" className="botao botao-ouro min-h-13 flex-1 basis-40 text-lg" disabled={locked}>
                  Criar partida
                </button>
                <button type="button" className="botao botao-papel min-h-13 flex-1 basis-44 px-2" disabled={locked} onClick={playSolo}>
                  <Bot className="size-5 shrink-0" aria-hidden="true" />
                  Jogar contra bots
                </button>
              </div>
            </form>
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
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="botao botao-ouro" onClick={() => navigate(LESSON_PATH)}>
              <GraduationCap className="size-5" aria-hidden="true" />
              Aprender jogando
            </button>
            <HelpButton ruleset={CLASSIC_RULESET} className="botao botao-mesa" label="Ver as regras" />
            <button type="button" className="botao botao-mesa" onClick={() => navigate(REPLAY_PATH)}>
              <Film className="size-4" aria-hidden="true" />
              Rever uma partida
            </button>
            <RecordButton className="botao botao-mesa" />
            <PreferencesButton className="botao botao-mesa" />
          </div>
          <p className="mt-10 text-sm text-nevoa">
            {BRAND.name}, versão {BRAND.version}. Créditos, empresas e personagens são fictícios.
          </p>
        </div>
      </section>
    </div>
  );
}
