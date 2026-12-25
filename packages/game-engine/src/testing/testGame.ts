import {
  PAWNS,
  PLAYER_COLORS,
  type CardId,
  type GameAction,
  type GameEvent,
  type GameEventType,
  type GameState,
  type Money,
  type PlayerId,
  type PlayerState,
  type PropertyId,
  type PropertyState,
  type Ruleset,
  type TableRules,
} from '@rota/shared';
import { applyAction, applySystemAction, type SystemAction } from '../applyAction';
import { hotelsOf, housesOf } from '../core/selectors';
import { createGame } from '../createGame';
import { getCard } from '../data/cards';
import { gameEventBodySchema } from '@rota/shared/events';
import { CLASSIC, createRuleset } from '../data/rulesets';
import { landsOfGroup } from '../data/titles';
import { findInvariantViolations } from '../invariants';
import { diceRng } from './rng';

/** As regras da Clássica com o que o teste quiser mudar. */
export const rulesetWith = (rules: Partial<TableRules> = {}): Ruleset => createRuleset({ ...CLASSIC.rules, ...rules });

export interface TestGameOptions {
  players?: number;
  rules?: Partial<TableRules>;
  timeLimitMs?: number;
  worthGoal?: Money;
}

const START = 1_000_000;

/**
 * Partida de mentira com jogadores "a", "b", "c"... na ordem alfabética.
 * Confere os invariantes e a forma dos eventos depois de cada ação, então todo teste também vigia a integridade.
 */
export class TestGame {
  state: GameState;
  now = START;
  lastEvents: GameEvent[] = [];

  constructor({ players = 2, rules, timeLimitMs, worthGoal }: TestGameOptions = {}) {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, players);
    const { state } = createGame(
      {
        id: 'teste',
        ruleset: rulesetWith(rules),
        timeLimitMs: timeLimitMs ?? null,
        worthGoal: worthGoal ?? null,
        players: ids.map((id, i) => ({ id, name: id.toUpperCase(), color: PLAYER_COLORS[i]!, pawn: PAWNS[i]! })),
      },
      { rng: { int: (max) => max - 1 }, now: this.now },
    );
    this.state = state;
  }

  player(id: PlayerId): PlayerState {
    return this.state.players[id]!;
  }

  property(id: PropertyId): PropertyState {
    return this.state.properties[id]!;
  }

  act(playerId: PlayerId, action: GameAction, ...dice: number[]): this {
    const result = applyAction(this.state, playerId, action, { rng: diceRng(...dice), now: this.now });
    return this.commit(result);
  }

  system(action: SystemAction, ...dice: number[]): this {
    return this.commit(applySystemAction(this.state, action, { rng: diceRng(...dice), now: this.now }));
  }

  /** Deixa o prazo da decisão vencer. Os dados são os que o jogo vai precisar lançar para concluir o turno. */
  runOut(...dice: number[]): this {
    this.now += this.state.ruleset.economy.decisionMs;
    return this.system({ type: 'TURN_TIMEOUT' }, ...dice);
  }

  roll(playerId: PlayerId, first: number, second: number): this {
    return this.act(playerId, { type: 'ROLL' }, first, second);
  }

  private commit(result: { state: GameState; events: GameEvent[] }): this {
    const problems = findInvariantViolations(result.state);
    if (problems.length > 0) throw new Error(`Invariante violado: ${problems.join('; ')}`);
    for (const event of result.events) gameEventBodySchema.parse(event);
    this.state = result.state;
    this.lastEvents = result.events;
    return this;
  }

  has(type: GameEventType): boolean {
    return this.lastEvents.some((event) => event.type === type);
  }

  // --- Preparação de cenários ------------------------------------------------

  /** Ajusta o saldo movendo a diferença de ou para o banco, sem criar dinheiro. */
  setCash(playerId: PlayerId, amount: number): this {
    this.state.bank.cash += this.player(playerId).cash - amount;
    this.player(playerId).cash = amount;
    return this;
  }

  place(playerId: PlayerId, position: number): this {
    this.player(playerId).position = position;
    return this;
  }

  give(playerId: PlayerId, ...propertyIds: PropertyId[]): this {
    for (const id of propertyIds) this.property(id).ownerId = playerId;
    return this;
  }

  giveGroup(playerId: PlayerId, groupId: string, level = 0): this {
    for (const land of landsOfGroup(groupId)) {
      this.give(playerId, land.id);
      this.setLevel(land.id, level);
    }
    return this;
  }

  setLevel(propertyId: PropertyId, level: number): this {
    const property = this.property(propertyId);
    this.state.bank.houses += housesOf(property.level) - housesOf(level);
    this.state.bank.hotels += hotelsOf(property.level) - hotelsOf(level);
    property.level = level;
    return this;
  }

  mortgaged(...propertyIds: PropertyId[]): this {
    for (const id of propertyIds) this.property(id).mortgaged = true;
    return this;
  }

  jail(playerId: PlayerId, attempts = 0): this {
    Object.assign(this.player(playerId), { position: 10, jailed: true, jailAttempts: attempts });
    if (this.state.currentPlayerId === playerId) this.state.phase = 'JAIL_DECISION';
    return this;
  }

  /** Coloca a carta no topo do baralho dela. */
  stackCard(cardId: CardId): this {
    const deck = this.state.decks[getCard(cardId).deck];
    deck.draw = [cardId, ...deck.draw.filter((id) => id !== cardId)];
    return this;
  }

  holdCard(playerId: PlayerId, cardId: CardId): this {
    const deck = this.state.decks[getCard(cardId).deck];
    deck.draw = deck.draw.filter((id) => id !== cardId);
    this.player(playerId).heldCards.push(cardId);
    return this;
  }
}
