import { KeyedRateLimiter } from '../middleware/rateLimit';
import { AppError } from '../services/errors';
import { isSamePassword } from '../services/password';
import { steadyNow } from '../services/steadyClock';
import type { Room } from './room';

/** Erros seguidos de um endereço que ainda não custam espera: gente de verdade erra ao digitar. */
const FREE_MISTAKES = 3;
const FIRST_WAIT_MS = 2_000;
const LONGEST_WAIT_MS = 5 * 60_000;
/** Depois disto sem errar, o endereço volta a ter crédito. Curto demais, bastaria descansar entre uma leva e outra. */
const FORGET_MS = 60 * 60_000;
/** Cabe uma mesa inteira entrando junto; depois, um dia de tentativas de mil endereços não cobre as senhas de 4 números. */
const ROOM_BURST = 30;
const ROOM_PER_MINUTE = 2;

interface Mistakes {
  count: number;
  /** Até quando o endereço espera, em `steadyNow`. */
  until: number;
}

const inWords = (ms: number): string => {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return seconds === 1 ? '1 segundo' : `${seconds} segundos`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
};

/**
 * Porta das salas com senha. Um limite por endereço barra quem tenta muitas senhas, e um por sala barra quem as
 * divide entre vários endereços. Os erros seguidos custam uma espera que dobra a cada um, contada para cada sala:
 * acertar a senha de uma não perdoa os erros em outra. Se perdoasse, bastaria ter uma sala própria e entrar nela a cada
 * três chutes na alheia.
 */
export class PasswordGate {
  private readonly byAddress: KeyedRateLimiter;
  private readonly byRoom: KeyedRateLimiter;
  /** Por sala e endereço. */
  private readonly mistakes = new Map<string, Mistakes>();

  constructor(private readonly factor: number) {
    this.byAddress = new KeyedRateLimiter(10 * factor, (10 / 60) * factor);
    this.byRoom = new KeyedRateLimiter(ROOM_BURST * factor, (ROOM_PER_MINUTE / 60) * factor);
  }

  /** Lança erro se a pessoa não puder passar. Só pode ser chamado de dentro da fila da sala. */
  async check(room: Room, password: string | undefined, address: string): Promise<void> {
    if (room.passwordHash === null) return;
    if (password === undefined) {
      throw new AppError('PASSWORD_REQUIRED', 'Sala com senha. Peça a senha a quem convidou você.');
    }
    const visitor = `${room.id} ${address}`;
    const wait = (this.mistakes.get(visitor)?.until ?? 0) - steadyNow();
    if (wait > 0) throw new AppError('RATE_LIMITED', `Muitas senhas erradas. Espere ${inWords(wait)} e tente de novo.`);
    // Antes de conferir: a conta da senha é cara de propósito, e não pode ser pedida à vontade.
    if (!this.byAddress.take(address) || !this.byRoom.take(room.id)) {
      throw new AppError('RATE_LIMITED', 'Muitas tentativas seguidas nesta sala. Espere um minuto e tente de novo.');
    }
    if (await isSamePassword(password, room.passwordHash)) {
      this.mistakes.delete(visitor);
      return;
    }
    this.punish(visitor);
    throw new AppError('WRONG_PASSWORD', 'Senha incorreta. Confira com quem convidou você.');
  }

  private punish(visitor: string): void {
    const count = (this.mistakes.get(visitor)?.count ?? 0) + 1;
    const extra = count - FREE_MISTAKES * this.factor;
    const wait = extra <= 0 ? 0 : Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (extra - 1));
    this.mistakes.set(visitor, { count, until: steadyNow() + wait });
  }

  sweep(): void {
    this.byAddress.sweep();
    this.byRoom.sweep();
    const forgotten = steadyNow() - FORGET_MS;
    for (const [visitor, { until }] of this.mistakes) if (until < forgotten) this.mistakes.delete(visitor);
  }
}
