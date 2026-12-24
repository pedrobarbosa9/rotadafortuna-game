import { ReplayError, activePlayers, applyReplayStep, netWorth, pauseAllTimers, playReplay, toPublicState } from '@rota/game-engine';
import type { GameEvent, GameState, Money, PlayerId, PublicGameState, Replay } from '@rota/shared';
import type { WorthLines } from '../../services/store';

/** Uma foto a cada tantos passos. Guardar todas gastaria centenas de megabytes em uma partida longa. */
const PHOTO_EVERY = 25;
/** Quanto se trabalha antes de devolver a vez à tela. */
const SLICE_MS = 12;

const breathe = (): Promise<void> => new Promise((done) => setTimeout(done));

/** Uma partida já refeita e conferida, em que se pode ir a qualquer jogada. */
export class Tape {
  private readonly photos: GameState[] = [];
  private readonly events: GameEvent[][] = [];
  /** Passos com algo a mostrar. Ligar e desligar um relógio não é uma jogada. */
  private readonly shown: number[] = [];
  /** Posições em que cada turno começa. */
  readonly turnStarts: number[] = [];

  private readonly worth: Record<PlayerId, (Money | null)[]> = {};

  private constructor(private readonly replay: Replay) {}

  /** Refaz tudo pelas regras. Falha se a partida não puder ser refeita ou terminar de outro jeito. */
  static async record(replay: Replay): Promise<Tape> {
    const tape = new Tape(replay);
    let slice = performance.now();
    try {
      for (const { state, events } of playReplay(replay)) {
        const step = tape.events.push([...events]) - 1;
        if (step % PHOTO_EVERY === 0) tape.photos.push(state);
        if (events.length > 0) {
          tape.shown.push(step);
          tape.weigh(state);
          if (events.some(({ type }) => type === 'TURN_STARTED')) tape.turnStarts.push(tape.shown.length - 1);
        }
        if (performance.now() - slice > SLICE_MS) {
          await breathe();
          slice = performance.now();
        }
      }
    } catch (error) {
      if (error instanceof ReplayError) throw error;
      throw new ReplayError('Uma jogada do arquivo não é possível pelas regras.', { cause: error });
    }
    return tape;
  }

  private weigh(state: GameState): void {
    const active = new Set(activePlayers(state).map(({ id }) => id));
    for (const id of state.order) {
      const line = (this.worth[id] ??= []);
      if (active.has(id)) line.push(netWorth(state, id));
      else if (line.at(-1) !== null) line.push(null);
    }
  }

  get worthLines(): WorthLines {
    return this.worth;
  }

  /** Última posição. A primeira é 0, com a partida recém-criada. */
  get last(): number {
    return this.shown.length - 1;
  }

  stateAt(position: number): PublicGameState {
    const target = this.shown[position]!;
    const photo = Math.floor(target / PHOTO_EVERY);
    let state = this.photos[photo]!;
    for (let step = photo * PHOTO_EVERY + 1; step <= target; step++) {
      state = applyReplayStep(state, this.replay.steps[step - 1]!).state;
    }
    // Os relógios são de um dia que já passou: ficam parados no que marcavam nesta jogada.
    const at = target === 0 ? this.replay.start.at : this.replay.steps[target - 1]!.at;
    return toPublicState(pauseAllTimers(state, at));
  }

  eventsAt = (position: number): GameEvent[] => this.events[this.shown[position]!]!;

  historyUntil(position: number, limit: number): GameEvent[] {
    return this.events
      .slice(0, this.shown[position]! + 1)
      .flat()
      .slice(-limit);
  }

  /** Em que turno (contado de 0) está uma posição. */
  turnAt(position: number): number {
    return this.turnStarts.findLastIndex((start) => start <= position);
  }
}
