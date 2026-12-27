import { FAST_MOTION, followStreak, isManagement, isManagementMoney, streakSpeed, type GameEvent, type GameUpdate, type Highlights, type PublicGameState, type Streak } from '@rota/shared';
import { announcementFor } from '../features/history/announcement';
import { flyMoney } from '../features/players/moneyFlight';
import { hasFastBots } from './botPace';
import { reportCrash } from './crashReport';
import { getPreferences } from './preferences';
import { playEvent, playSound, soundAfter } from './sound';
import { EMPTY_SCENE, announce, getState, setScene, setState } from './store';
import { vibrateFor } from './vibration';

const TIMING = {
  diceRoll: 900,
  diceRead: 420,
  step: 165,
  glide: 650,
  // Dá para ler com calma; quem terminar antes dispensa a carta.
  card: 7_000,
  // Quem revê a partida já escolheu o ritmo, e pode parar quando quiser.
  cardInReplay: 3_500,
  money: 380,
  short: 260,
  elimination: 400,
};
/** Com tantas jogadas acumuladas (aba em segundo plano), vale mais alcançar do que animar. */
const MAX_BACKLOG = 3;
const HISTORY_LIMIT = 600;

/** O que o texto estragaria se viesse antes da animação. */
const SPOILERS: ReadonlySet<GameEvent['type']> = new Set<GameEvent['type']>(['DICE_ROLLED', 'PLAYER_MOVED', 'CARD_DRAWN']);

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

let queue: GameUpdate[] = [];
let running = false;
/** Trocado a cada recomeço; animações de uma época antiga param sozinhas. */
let epoch = 0;
let skipWait: (() => void) | null = null;
/** As repetições de quem constrói ou vende em sequência passam depressa, como no servidor. */
let streak: Streak | null = null;
let rollId = 0;
let floatId = 0;
/** Quantas vezes mais rápido que o normal a repetição de uma partida é mostrada. */
let pace = 1;

export const setPace = (value: number): void => {
  pace = value;
};

/**
 * Hora de alcançar a mesa em vez de animar: há jogadas demais acumuladas, ou um leilão já está
 * correndo no servidor. Ninguém pode perder tempo de lance lendo a carta de outra pessoa.
 */
const isBehind = (): boolean => queue.length > MAX_BACKLOG || queue.slice(1).some(({ state }) => state.auction !== null);

const positionsOf = (state: PublicGameState): Record<string, number> =>
  Object.fromEntries(Object.values(state.players).map((player) => [player.id, player.position]));
const jailedOf = (state: PublicGameState): Record<string, boolean> =>
  Object.fromEntries(Object.values(state.players).map((player) => [player.id, player.jailed]));
const cashOf = (state: PublicGameState): Record<string, number> =>
  Object.fromEntries(Object.values(state.players).map((player) => [player.id, player.cash]));

/** Mostra um estado imediatamente, sem animação (entrada, reconexão). */
export function presentNow(state: PublicGameState | null, history: GameEvent[], highlights: Highlights = null): void {
  epoch += 1;
  queue = [];
  running = false;
  skipWait = null;
  streak = null;
  setState({
    game: state,
    history,
    highlights,
    announcements: [],
    scene: state
      ? {
          ...EMPTY_SCENE,
          positions: positionsOf(state),
          jailed: jailedOf(state),
          cash: cashOf(state),
          dice: state.dice ? { values: state.dice, rolling: false, rollId: ++rollId } : null,
        }
      : EMPTY_SCENE,
  });
}

/** Esta tela já tem este estado, encenado ou na fila para isso. */
export function isKnown({ id, version }: PublicGameState): boolean {
  const last = queue.at(-1)?.state ?? getState().game;
  return last !== null && last.id === id && version <= last.version;
}

/** Recebe uma jogada oficial e a encena depois das que já estão na fila. */
export function present(update: GameUpdate): void {
  if (isKnown(update.state)) return;
  if ((queue.at(-1)?.state ?? getState().game)?.id !== update.state.id) {
    presentNow(update.state, update.events, update.highlights);
    return;
  }
  queue.push(update);
  if (!running) void run();
  else if (isBehind()) skipWait?.();
}

/** Dispensa a espera atual (por exemplo, a leitura de uma carta). */
export function skipPause(): void {
  skipWait?.();
}

/** Um acontecimento que não dá para encenar não pode parar a fila: a mesa ficaria congelada, com os botões travados. */
async function run(): Promise<void> {
  const own = epoch;
  try {
    await playQueue(own);
  } catch (error) {
    reportCrash(error);
    const last = queue.at(-1);
    if (epoch === own && last) presentNow(last.state, getState().history, last.highlights);
  }
}

async function playQueue(own: number): Promise<void> {
  running = true;
  while (queue.length > 0) {
    const update = queue[0]!;
    // O CSS divide por isto as durações dele. Sem isso, o peão andaria com o dado ainda girando.
    document.documentElement.style.setProperty('--ritmo', String(speedNow()));
    if (update.events.length > 0) setScene({ busy: true });
    for (const [index, event] of update.events.entries()) {
      // Antes da animação: a carta fica segundos na tela, e quem ouve não pode saber dela só no fim.
      const { local, session } = getState();
      const myId = local ? (local.kind === 'lesson' ? local.playerId : '') : (session?.playerId ?? '');
      const spoken = announcementFor(event, update.state, myId);
      if (spoken) announce(spoken);
      playEvent(event, myId);
      // O valor aparece junto com o dinheiro que se move. Dados, peão e carta contam antes a própria história.
      const isSpoiler = SPOILERS.has(event.type);
      // A obra e o preço dela entram juntos no histórico: separados, o total da sequência piscaria com o valor antigo.
      const cost = isManagement(event) ? update.events.slice(index + 1, index + 2).filter(isManagementMoney) : [];
      const isTold = index > 0 && isManagement(update.events[index - 1]!) && isManagementMoney(event);
      if (!isSpoiler && !isTold) tell(event, ...cost);
      streak = followStreak(streak, event);
      await play(event, own);
      if (epoch !== own) return;
      if (isSpoiler) tell(event);
    }
    queue.shift();
    commit(update, queue.length > 0);
  }
  running = false;
}

const tell = (...events: GameEvent[]): void => setState({ history: [...getState().history, ...events].slice(-HISTORY_LIMIT) });

function commit({ state, highlights }: GameUpdate, more: boolean): void {
  const { scene, game, local, session } = getState();
  // Com mais jogadas na fila, só a última diz o que a pessoa precisa fazer agora. No replay, ninguém precisa de nada.
  if (!more && !local && session) {
    const sound = soundAfter(game, state, session.playerId);
    playSound(sound);
    vibrateFor(sound);
  }
  setState({
    game: state,
    highlights,
    scene: {
      ...scene,
      positions: positionsOf(state),
      jailed: jailedOf(state),
      cash: cashOf(state),
      card: null,
      gliding: false,
      dice: scene.dice,
      busy: more,
    },
  });
}

const isReplay = (): boolean => getState().local?.kind === 'replay';

function isRushed(): boolean {
  const { local, room } = getState();
  return getPreferences().fastMotion || (!local && room !== null && hasFastBots(room));
}

const speedNow = (): number => (isReplay() ? pace : isRushed() ? FAST_MOTION : 1);

/** Quem pediu pressa não lê mais depressa: ela vale para o movimento, e não para as cartas. */
const wait = (ms: number): Promise<void> => pause(ms / speedNow() / streakSpeed(streak));
const readingWait = (): Promise<void> => pause(isReplay() ? TIMING.cardInReplay / pace : TIMING.card);

function pause(ms: number): Promise<void> {
  if (document.hidden || isBehind()) return Promise.resolve();
  return new Promise((done) => {
    const finish = (): void => {
      clearTimeout(timer);
      skipWait = null;
      done();
    };
    const timer = setTimeout(finish, ms);
    skipWait = finish;
  });
}

const movementWait = (ms: number): Promise<void> => (motionQuery.matches ? Promise.resolve() : wait(ms));

async function play(event: GameEvent, own: number): Promise<void> {
  const { scene } = getState();
  switch (event.type) {
    case 'DICE_ROLLED':
      setScene({ dice: { values: event.dice, rolling: true, rollId: ++rollId } });
      await movementWait(TIMING.diceRoll);
      if (epoch !== own) return;
      setScene({ dice: { values: event.dice, rolling: false, rollId } });
      return wait(TIMING.diceRead);

    case 'PLAYER_MOVED':
      return move(event, own);

    case 'JAILED':
    case 'RELEASED':
      setScene({ jailed: { ...scene.jailed, [event.playerId]: event.type === 'JAILED' } });
      return;

    case 'CARD_DRAWN':
      setScene({ card: { cardId: event.cardId, playerId: event.playerId } });
      await readingWait();
      if (epoch === own) setScene({ card: null });
      return;

    case 'MONEY': {
      const cash = { ...scene.cash };
      const floats = { ...scene.floats };
      floatId += 1;
      if (event.from !== 'BANK') {
        cash[event.from] = (cash[event.from] ?? 0) - event.amount;
        floats[event.from] = { id: floatId, amount: -event.amount };
      }
      if (event.to !== 'BANK') {
        cash[event.to] = (cash[event.to] ?? 0) + event.amount;
        floats[event.to] = { id: floatId, amount: event.amount };
      }
      setScene({ cash, floats });
      // Só entre pessoas: com o banco, o dinheiro vai e vem em quase toda jogada, e o enfeite cansaria.
      const [payer, receiver] = [getState().game?.players[event.from], getState().game?.players[event.to]];
      if (payer && receiver && !motionQuery.matches && !document.hidden && !isBehind()) flyMoney(payer.name, receiver.name, event.amount, speedNow());
      return wait(TIMING.money);
    }

    case 'PROPERTY_BOUGHT':
    case 'AUCTION_WON':
    case 'BUILT':
    case 'BUILDING_SOLD':
    case 'MORTGAGED':
    case 'REDEEMED':
      setScene({ highlight: event.propertyId });
      return wait(TIMING.short);

    case 'PLAYER_ELIMINATED':
      setScene({ elimination: event });
      return wait(TIMING.elimination);

    default:
      return;
  }
}

async function move(event: Extract<GameEvent, { type: 'PLAYER_MOVED' }>, own: number): Promise<void> {
  const place = (position: number): void =>
    setScene({ positions: { ...getState().scene.positions, [event.playerId]: position } });

  if (event.mode === 'DIRECT' || motionQuery.matches) {
    setScene({ gliding: true });
    place(event.to);
    await wait(TIMING.glide);
    if (epoch === own) setScene({ gliding: false });
    return;
  }
  const direction = event.mode === 'FORWARD' ? 1 : -1;
  let position = event.from;
  do {
    position = (position + direction + 40) % 40;
    place(position);
    await wait(TIMING.step);
    if (epoch !== own) return;
  } while (position !== event.to);
  return wait(TIMING.short);
}
