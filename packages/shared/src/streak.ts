import type { GameEvent, MoneyReason, PlayerId } from './domain';

const MANAGEMENT = ['BUILT', 'BUILDING_SOLD', 'GROUP_LIQUIDATED', 'MORTGAGED', 'REDEEMED'] as const;
/** O dinheiro de cada uma, que vem logo depois dela. */
const MANAGEMENT_MONEY: ReadonlySet<MoneyReason> = new Set<MoneyReason>(['BUILD', 'BUILDING_SALE', 'MORTGAGE', 'REDEEM']);

/** Construir, vender, hipotecar ou resgatar: o que se costuma fazer várias vezes seguidas. */
export type ManagementEvent = Extract<GameEvent, { type: (typeof MANAGEMENT)[number] }>;

const TYPES: ReadonlySet<string> = new Set(MANAGEMENT);
export const isManagement = (event: GameEvent): event is ManagementEvent => TYPES.has(event.type);
export const isManagementMoney = (event: GameEvent): event is Extract<GameEvent, { type: 'MONEY' }> => event.type === 'MONEY' && MANAGEMENT_MONEY.has(event.reason);

/** Uma pessoa mexendo nos próprios títulos sem mais nada acontecer no meio. */
export interface Streak {
  playerId: PlayerId;
  steps: number;
}

/** A sequência depois deste acontecimento. Qualquer coisa que não seja gestão a termina. */
export function followStreak(streak: Streak | null, event: GameEvent): Streak | null {
  if (isManagement(event)) {
    const { playerId } = event;
    return { playerId, steps: streak?.playerId === playerId ? streak.steps + 1 : 1 };
  }
  return isManagementMoney(event) ? streak : null;
}

/**
 * Quantas vezes mais depressa passa cada repetição. A primeira casa se vê com calma; a décima só faz a mesa esperar.
 * O servidor usa a mesma conta para o bot não correr na frente da tela.
 */
export const streakSpeed = (streak: Streak | null): number => (streak && streak.steps > 1 ? 3 : 1);
