import {
  GAME_STATE_VERSION,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type DeckId,
  type DeckState,
  type GameState,
  type Money,
  type Pawn,
  type PlayerColor,
  type PlayerId,
  type PlayerState,
  type Ruleset,
} from '@rota/shared';
import { Draft, type EngineContext, type EngineResult } from './core/draft';
import { RuleError } from './core/errors';
import { shuffle, type Rng } from './core/rng';
import { createTimer } from './core/timer';
import { START_POSITION } from './data/board';
import { cardIdsOfDeck } from './data/cards';
import { TITLES } from './data/titles';
import { dealStartingTitles } from './rules/startingTitles';
import { renewTurnTimer } from './rules/timeout';
import { settle, startTurn } from './rules/turn';

export interface GameSetup {
  id: string;
  ruleset: Ruleset;
  timeLimitMs: number | null;
  /** Sem contar os títulos do começo: o que eles valem entra aqui depois do sorteio. */
  worthGoal: Money | null;
  players: { id: PlayerId; name: string; color: PlayerColor; pawn: Pawn }[];
}

function createPlayer(setup: GameSetup['players'][number], cash: number): PlayerState {
  return {
    ...setup,
    position: START_POSITION,
    cash,
    status: 'ACTIVE',
    jailed: false,
    jailAttempts: 0,
    heldCards: [],
    eliminationOrder: null,
    stats: { rentReceived: 0, rentPaid: 0, laps: 0, purchases: 0, buildings: 0, trades: 0, timesJailed: 0 },
  };
}

function createDeck(deck: DeckId, rng: Rng): DeckState {
  return { draw: shuffle(cardIdsOfDeck(deck), rng), discard: [] };
}

/** Sorteia a ordem, embaralha as cartas, distribui o dinheiro e abre o primeiro turno. */
export function createGame(setup: GameSetup, context: EngineContext): EngineResult {
  const { players, ruleset } = setup;
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new RuleError('INVALID_SETUP', `A partida precisa de ${MIN_PLAYERS} a ${MAX_PLAYERS} jogadores.`);
  }
  if (new Set(players.map((player) => player.id)).size !== players.length) {
    throw new RuleError('INVALID_SETUP', 'Há jogadores repetidos.');
  }

  const { economy } = ruleset;
  const order = shuffle(players.map((player) => player.id), context.rng);
  const initial: GameState = {
    schemaVersion: GAME_STATE_VERSION,
    id: setup.id,
    ruleset: structuredClone(ruleset),
    phase: 'WAITING_FOR_ROLL',
    turn: 0,
    order,
    currentPlayerId: order[0]!,
    players: Object.fromEntries(
      players.map((player) => [player.id, createPlayer(player, economy.startingCash)]),
    ),
    properties: Object.fromEntries(
      TITLES.map((title) => [title.id, { ownerId: null, mortgaged: false, level: 0 }]),
    ),
    forSale: [],
    bank: {
      cash: economy.bankReserve - economy.startingCash * players.length,
      issued: 0,
      houses: economy.houseStock,
      hotels: economy.hotelStock,
    },
    festival: null,
    decks: {
      OPORTUNIDADE: createDeck('OPORTUNIDADE', context.rng),
      CONTRATEMPO: createDeck('CONTRATEMPO', context.rng),
    },
    dice: null,
    doublesCount: 0,
    hasRolled: false,
    extraRoll: false,
    turnEnding: false,
    pendingPurchase: null,
    openVisit: null,
    openFestival: false,
    auction: null,
    debts: [],
    trades: [],
    worthGoal: setup.worthGoal,
    ending: null,
    endRefusedTurn: null,
    clock: setup.timeLimitMs === null ? null : createTimer(setup.timeLimitMs, context.now),
    turnTimer: null,
    version: 0,
    step: 0,
    eventSeq: 0,
    nextId: 0,
    eliminations: 0,
    startedAt: context.now,
    endedAt: null,
    result: null,
  };

  const draft = new Draft(initial, context);
  draft.emit({ type: 'GAME_STARTED', order, startingCash: economy.startingCash });
  const dealt = dealStartingTitles(draft);
  // A meta pede o mesmo esforço com ou sem títulos no começo.
  if (draft.state.worthGoal !== null) draft.state.worthGoal += dealt;
  startTurn(draft, order[0]!);
  settle(draft);
  renewTurnTimer(draft);
  return draft.finish();
}
