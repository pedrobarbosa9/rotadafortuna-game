import { BUILD_RULES, PAWNS, PLAYER_COLORS, RULE_LIMITS, STARTING_TITLES_OPTIONS, type GameAction, type GameState, type PlayerId, type TableRules } from '@rota/shared';
import * as fc from 'fast-check';
import {
  GROUPS,
  PRESETS,
  applyAction,
  applySystemAction,
  canLiquidateGroup,
  checkTradeTerms,
  createGame,
  createRuleset,
  getPropertyActions,
  getTurnActions,
  minimumBid,
  type Rng,
  type SystemAction,
} from '../src';
import { chooseBotMove, chooseRandomMove, seededRng } from '../src/testing';

export type Step = { by: PlayerId; action: GameAction } | { by: null; action: SystemAction };

/** Quantas partidas cada propriedade experimenta. `npm run test:property` pede mais, e pode repetir uma semente. */
const seed = Number(process.env.PROPERTY_SEED);
export const RUNS: fc.Parameters<unknown> = {
  numRuns: Number(process.env.PROPERTY_RUNS) || 200,
  ...(Number.isInteger(seed) && process.env.PROPERTY_SEED ? { seed } : {}),
};

const limited = (rule: keyof typeof RULE_LIMITS): fc.Arbitrary<number> => {
  const { min, max, step } = RULE_LIMITS[rule];
  return fc.nat((max - min) / step).map((steps) => min + steps * step);
};

/** Um conjunto pronto ou qualquer mesa que o servidor aceitaria. */
export const arbitraryRules: fc.Arbitrary<TableRules> = fc.oneof(
  fc.constantFrom(...PRESETS.map(({ rules }) => rules)),
  fc.record({
    startingCash: limited('startingCash'),
    salary: limited('salary'),
    bail: limited('bail'),
    decisionSeconds: limited('decisionSeconds'),
    auctionOnDecline: fc.boolean(),
    buildRule: fc.constantFrom(...BUILD_RULES),
    startingTitles: fc.constantFrom(...STARTING_TITLES_OPTIONS),
    festival: fc.boolean(),
    auctionSeconds: limited('auctionSeconds'),
    doublesFullGroupRent: fc.boolean(),
    housesPerHotel: fc.constantFrom(3 as const, 4 as const),
    hotelRentPercent: limited('hotelRentPercent'),
    skipsIdle: fc.boolean(),
  }),
);

/** Metas baixas de propósito, para a partida chegar lá nas poucas jogadas de um caso. */
const arbitraryGoal = fc.option(fc.constantFrom(105, 120, 150), { freq: 2 });
const goalOf = ({ startingCash }: TableRules, percent: number | null): number | null =>
  percent === null ? null : Math.floor((startingCash * percent) / 100);

/** Uma hora longe de qualquer prazo já vencido. */
export const LATER = 10_000_000;

/**
 * Um estado a que se chega jogando. Montar um do nada daria estados impossíveis, e uma falha neles não diria nada. Ao
 * encolher um caso, o fast-check diminui `played`: a partida mais curta que ainda falha.
 */
export const arbitraryState: fc.Arbitrary<GameState> = fc
  .record({
    seed: fc.nat(1_000_000),
    players: fc.integer({ min: 2, max: 6 }),
    rules: arbitraryRules,
    hasClock: fc.boolean(),
    goalPercent: arbitraryGoal,
    /** Jogadas até aqui, a maioria do bot (que constrói e quebra gente) e o resto sem critério. */
    played: fc.nat(240),
    wildness: fc.constantFrom(0, 3, 10),
  })
  .map(({ seed, players, rules, hasClock, goalPercent, played, wildness }) => {
    const rng = seededRng(seed);
    let { state } = createGame(
      {
        id: `propriedade-${seed}`,
        ruleset: createRuleset(rules),
        timeLimitMs: hasClock ? 3_600_000 : null,
        worthGoal: goalOf(rules, goalPercent),
        players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! })),
      },
      { rng, now: 0 },
    );
    if (hasClock) state = applySystemAction(state, { type: 'SET_TIMERS', clockRunning: true, auctionRunning: true }, { rng, now: 0 }).state;
    for (let i = 0; i < played && state.phase !== 'GAME_OVER'; i++) {
      const choose = rng.int(10) < wildness ? chooseRandomMove : chooseBotMove;
      const { playerId, action } = choose(state, rng);
      state = applyAction(state, playerId, action, { rng, now: i }).state;
    }
    return state;
  })
  .filter((state) => state.phase !== 'GAME_OVER');

/** Tudo o que a interface oferece agora, a todos os lugares da mesa. */
export function offeredActions(state: GameState): Extract<Step, { by: PlayerId }>[] {
  const steps: Extract<Step, { by: PlayerId }>[] = [];
  for (const by of state.order) {
    const turn = getTurnActions(state, by);
    const offer = (isAllowed: boolean, action: GameAction): void => {
      if (isAllowed) steps.push({ by, action });
    };
    offer(turn.roll.allowed, { type: 'ROLL' });
    offer(turn.payBail.allowed, { type: 'PAY_BAIL' });
    offer(turn.useJailPass.allowed, { type: 'USE_JAIL_PASS' });
    offer(turn.buy.allowed, { type: 'BUY' });
    offer(turn.declinePurchase.allowed, { type: 'DECLINE_PURCHASE' });
    offer(turn.endTurn.allowed, { type: 'END_TURN' });
    offer(turn.payDebt.allowed, { type: 'PAY_DEBT' });
    offer(turn.raiseAndPay.allowed, { type: 'RAISE_AND_PAY' });
    offer(turn.declareBankruptcy.allowed, { type: 'DECLARE_BANKRUPTCY' });
    offer(turn.proposeEnd.allowed, { type: 'PROPOSE_END' });
    if (state.ending && state.players[by]!.status === 'ACTIVE') {
      offer(turn.agreeToEnd.allowed, { type: 'ANSWER_END', proposalId: state.ending.id, agrees: true });
      offer(true, { type: 'ANSWER_END', proposalId: state.ending.id, agrees: false });
    }
    offer(turn.passBid.allowed, { type: 'PASS_BID' });
    if (turn.bid.allowed) {
      offer(true, { type: 'BID', amount: minimumBid(state) });
      offer(true, { type: 'BID', amount: state.players[by]!.cash });
    }
    for (const propertyId of Object.keys(state.properties)) {
      const actions = getPropertyActions(state, by, propertyId);
      offer(actions.build.allowed, { type: 'BUILD', propertyId });
      offer(actions.sellBuilding.allowed, { type: 'SELL_BUILDING', propertyId });
      offer(actions.mortgage.allowed, { type: 'MORTGAGE', propertyId });
      offer(actions.redeem.allowed, { type: 'REDEEM', propertyId });
      offer(actions.putUpForSale.allowed, { type: 'SET_FOR_SALE', propertyId, isOn: true });
      offer(actions.takeOffSale.allowed, { type: 'SET_FOR_SALE', propertyId, isOn: false });
      offer(actions.startFestival.allowed, { type: 'START_FESTIVAL', propertyId });
    }
    for (const { id: groupId } of GROUPS) offer(canLiquidateGroup(state, by, groupId).allowed, { type: 'LIQUIDATE_GROUP', groupId });
    for (const trade of state.trades) {
      if (trade.fromId === by) offer(turn.trade.allowed, { type: 'CANCEL_TRADE', tradeId: trade.id });
      if (trade.toId === by) offer(turn.trade.allowed, { type: 'DECLINE_TRADE', tradeId: trade.id });
      if (trade.toId === by) offer(turn.trade.allowed, { type: 'ACCEPT_TRADE', tradeId: trade.id, acknowledgeMortgages: true });
    }
    for (const toId of state.order) {
      if (toId === by || !turn.propose.allowed) continue;
      const mine = Object.keys(state.properties).filter((id) => state.properties[id]!.ownerId === by);
      const terms = { offer: { cash: 0, propertyIds: mine.slice(0, 1), cardIds: [] }, request: { cash: 10_000, propertyIds: [], cardIds: [] } };
      const canPropose = checkTradeTerms(state, { fromId: by, toId, ...terms }) === null;
      offer(canPropose, { type: 'PROPOSE_TRADE', toId, ...terms, acknowledgeMortgages: true });
    }
  }
  return steps;
}

/** O que o servidor pode fazer sozinho agora: prazos e gente que sai. */
function serverActions(state: GameState): Step[] {
  const steps: Step[] = [
    { by: null, action: { type: 'SET_TIMERS', clockRunning: false, auctionRunning: false } },
    { by: null, action: { type: 'SET_TIMERS', clockRunning: true, auctionRunning: true } },
    ...state.order.map((playerId): Step => ({ by: null, action: { type: 'ABANDON', playerId } })),
  ];
  if (state.auction) steps.push({ by: null, action: { type: 'AUCTION_TIMEOUT' } });
  if (state.turnTimer) steps.push({ by: null, action: { type: 'TURN_TIMEOUT' } });
  if (state.clock) steps.push({ by: null, action: { type: 'TIME_UP' } });
  return steps;
}

/** Escolhas ainda sem estado: a ação de verdade sai da lista do que for possível quando chegar a vez dela. */
export const arbitraryChoice = fc.record({ pick: fc.nat(10_000), seed: fc.nat(1_000_000), isServer: fc.nat(11).map((n) => n === 0) });
export type Choice = typeof arbitraryChoice extends fc.Arbitrary<infer T> ? T : never;

/** De 5 a 20 ações seguidas. */
export const arbitraryTurn: fc.Arbitrary<Choice[]> = fc.array(arbitraryChoice, { minLength: 5, maxLength: 20 });

/** As que fazem a partida andar. Sem preferência por elas, as dezenas de propostas e obras possíveis tomariam quase toda a vez. */
const ADVANCES = new Set<GameAction['type']>(['ROLL', 'BUY', 'DECLINE_PURCHASE', 'END_TURN', 'PAY_DEBT', 'RAISE_AND_PAY']);

export function chooseStep(state: GameState, { pick, isServer }: Choice): Step {
  const offered = offeredActions(state);
  const advances = offered.filter(({ action }) => ADVANCES.has(action.type));
  const mine = pick % 2 === 0 && advances.length > 0 ? advances : offered;
  const options: Step[] = isServer || offered.length === 0 ? serverActions(state) : mine;
  return options[Math.floor(pick / 2) % options.length]!;
}

export function perform(state: GameState, step: Step, seed: number, now: number, rng: Rng = seededRng(seed)): ReturnType<typeof applyAction> {
  const context = { rng, now };
  return step.by === null ? applySystemAction(state, step.action, context) : applyAction(state, step.by, step.action, context);
}

const id = fc.oneof(fc.constantFrom('p0', 'p1', 'p9', 'umarizal', 'barra', 'belem', '', '__proto__', 'constructor'), fc.string({ maxLength: 12 }));
const money = fc.oneof(fc.constantFrom(0, 1, -1, 10_000, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER), fc.integer());
const side = fc.record({ cash: money, propertyIds: fc.array(id, { maxLength: 4 }), cardIds: fc.array(id, { maxLength: 2 }) });

/** Qualquer coisa com a forma de uma ação, inclusive o que o esquema da rede já teria barrado. */
export const arbitraryNonsense: fc.Arbitrary<{ by: PlayerId; action: GameAction }> = fc.record({
  by: fc.constantFrom('p0', 'p1', 'p2'),
  action: fc.oneof(
    fc.constantFrom<GameAction>({ type: 'ROLL' }, { type: 'BUY' }, { type: 'DECLINE_PURCHASE' }, { type: 'END_TURN' }, { type: 'PAY_BAIL' }, { type: 'USE_JAIL_PASS' }, { type: 'PASS_BID' }, { type: 'PAY_DEBT' }, { type: 'RAISE_AND_PAY' }, { type: 'DECLARE_BANKRUPTCY' }, { type: 'PROPOSE_END' }),
    fc.record({ type: fc.constant('ANSWER_END' as const), proposalId: id, agrees: fc.boolean() }),
    fc.record({ type: fc.constant('BID' as const), amount: money }),
    fc.record({ type: fc.constantFrom('BUILD' as const, 'SELL_BUILDING' as const, 'MORTGAGE' as const, 'REDEEM' as const), propertyId: id }),
    fc.record({ type: fc.constant('LIQUIDATE_GROUP' as const), groupId: id }),
    fc.record({ type: fc.constant('ACCEPT_TRADE' as const), tradeId: id, acknowledgeMortgages: fc.boolean() }),
    fc.record({ type: fc.constantFrom('DECLINE_TRADE' as const, 'CANCEL_TRADE' as const), tradeId: id }),
    fc.record({ type: fc.constant('SET_FOR_SALE' as const), propertyId: id, isOn: fc.boolean() }),
    fc.record({ type: fc.constant('PROPOSE_TRADE' as const), toId: id, offer: side, request: side, acknowledgeMortgages: fc.boolean() }),
  ) as fc.Arbitrary<GameAction>,
});

/** Uma partida desde o começo, para o juiz de `referee.ts` conferir. */
export const arbitraryMatch = fc
  .record({
    seed: fc.nat(1_000_000),
    players: fc.integer({ min: 2, max: 6 }),
    rules: arbitraryRules,
    choose: fc.constantFrom(chooseRandomMove, chooseBotMove),
    maxMoves: fc.nat(300),
    withAbandons: fc.boolean(),
    hasClock: fc.boolean(),
    goalPercent: arbitraryGoal,
  })
  .map(({ goalPercent, ...match }) => ({ ...match, worthGoal: goalOf(match.rules, goalPercent) ?? undefined }));
