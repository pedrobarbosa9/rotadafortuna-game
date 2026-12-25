import { CLASSIC, applyAction, createGame, createRuleset, type EngineResult } from '@rota/game-engine';
import { BOT_NAMES, type GameAction, type GameState, type PlayerId } from '@rota/shared';

export const STUDENT: PlayerId = 'aluno';
export const RIVAL: PlayerId = 'bot';
export const RIVAL_NAME = BOT_NAMES[0];

type Dice = readonly [number, number];
interface Move {
  action: GameAction;
  dice?: Dice;
}

export interface LessonStep {
  /** O que a pessoa precisa fazer. A lição só anda com isto, e qualquer outra jogada espera a partida de verdade. */
  expects: GameAction['type'];
  text: string;
  /** Enquanto a jogada acontece na mesa. */
  meanwhile: string;
  dice?: Dice;
  /** O que o bot faz em seguida. */
  reply?: readonly Move[];
}

/** O caminho mais curto que passa por tudo: andar, comprar, construir, pagar aluguel e sair da detenção. */
export const LESSON: readonly LessonStep[] = [
  {
    expects: 'ROLL',
    dice: [1, 2],
    text: 'Você já tem Cidade Velha. Lance os dados para andar pelo tabuleiro.',
    meanwhile: 'A soma dos dados é quantas casas o peão anda.',
  },
  {
    expects: 'BUY',
    text: 'Umarizal não tem dono. Compre: daqui em diante, quem parar nele paga aluguel a você.',
    meanwhile: 'O preço vai para o banco, e o título é seu.',
  },
  {
    expects: 'BUILD',
    text: 'Você completou um grupo de cor, e só assim se pode construir. Abra um dos seus títulos e construa uma casa.',
    meanwhile: 'Cada casa aumenta muito o aluguel.',
  },
  {
    expects: 'END_TURN',
    text: 'O aluguel subiu. Você ainda poderia construir mais, mas guarde dinheiro para os aluguéis dos outros. Encerre o turno.',
    meanwhile: `Agora é a vez de ${RIVAL_NAME}. Acompanhe.`,
    reply: [{ action: { type: 'ROLL' }, dice: [3, 4] }, { action: { type: 'BUY' } }, { action: { type: 'END_TURN' } }],
  },
  {
    expects: 'ROLL',
    dice: [1, 3],
    text: `${RIVAL_NAME} comprou Rio Vermelho. Sua vez de novo: lance os dados.`,
    meanwhile: 'Quem para no título de outra pessoa paga aluguel.',
  },
  {
    expects: 'END_TURN',
    text: `Você parou em Rio Vermelho, e o aluguel já foi pago a ${RIVAL_NAME}. A cobrança é automática. Encerre o turno.`,
    meanwhile: `Vez de ${RIVAL_NAME}.`,
    reply: [{ action: { type: 'ROLL' }, dice: [1, 2] }, { action: { type: 'END_TURN' } }],
  },
  {
    expects: 'ROLL',
    dice: [2, 3],
    text: `${RIVAL_NAME} parou na casa da detenção, mas só de visita, e não acontece nada. Lance os dados.`,
    meanwhile: 'Nas casas de Oportunidade e Contratempo, sai uma carta. Ir para a detenção encerra o turno na hora.',
    reply: [{ action: { type: 'ROLL' }, dice: [4, 6] }, { action: { type: 'END_TURN' } }],
  },
  {
    expects: 'PAY_BAIL',
    text: 'A carta mandou você para a detenção. Para sair, você pode tentar uma dupla nos dados ou pagar a fiança. Desta vez, pague.',
    meanwhile: 'A fiança vai para o banco, e você volta a andar.',
  },
];

/** Uma partida das regras clássicas, já com o necessário para o roteiro caber em poucos turnos. */
export function lessonGame(now: number): EngineResult {
  const { state, events } = createGame(
    {
      id: 'licao',
      ruleset: createRuleset(CLASSIC.rules),
      timeLimitMs: null,
      worthGoal: null,
      players: [
        { id: STUDENT, name: 'Você', color: 'celeste', pawn: 'capivara' },
        { id: RIVAL, name: RIVAL_NAME, color: 'coral', pawn: 'tucano' },
      ],
    },
    // O maior sorteio mantém cada item onde está: a ordem não muda.
    { rng: { int: (maxExclusive) => maxExclusive - 1 }, now },
  );
  const { draw } = state.decks.CONTRATEMPO;
  const jailCard = 'co-mandado';
  return {
    events,
    state: {
      ...state,
      properties: { ...state.properties, 'cidade-velha': { ownerId: STUDENT, mortgaged: false, level: 0 } },
      decks: { ...state.decks, CONTRATEMPO: { discard: [], draw: [jailCard, ...draw.filter((id) => id !== jailCard)] } },
    },
  };
}

export function playMove(state: GameState, playerId: PlayerId, { action, dice }: Move, now: number): EngineResult {
  const faces = dice ? [...dice] : [];
  const int = (maxExclusive: number): number => (maxExclusive === 6 && faces.length > 0 ? faces.shift()! - 1 : 0);
  return applyAction(state, playerId, action, { rng: { int }, now });
}
