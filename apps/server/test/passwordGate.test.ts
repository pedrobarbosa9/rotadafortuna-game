import { scryptSync } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PasswordGate } from '../src/rooms/passwordGate';
import type { Room } from '../src/rooms/room';
import { AppError } from '../src/services/errors';

/** Dias de tentativas em segundos: o relógio é de mentira, e a senha gravada custa o mínimo para conferir. */
let now = 0;
beforeEach(() => void vi.spyOn(performance, 'now').mockImplementation(() => now));
afterEach(() => void vi.restoreAllMocks());

const HOUR = 3_600_000;

function roomWith(id: string, password: string): Room {
  const salt = Buffer.alloc(16, 7);
  const key = scryptSync(password, salt, 32, { N: 2, r: 1, p: 1 });
  return { id, passwordHash: ['scrypt', 1, 1, 1, salt.toString('hex'), key.toString('hex')].join('-') } as Room;
}

/** Quantas senhas erradas chegam a ser conferidas. `ownRoom`: entre um chute e outro, entra em uma sala cuja senha conhece. */
async function guesses(addresses: number, hours: number, { ownRoom = false, rest = 0 } = {}): Promise<number> {
  const gate = new PasswordGate(1);
  const [target, own] = [roomWith('alheia', 'mar aberto'), roomWith('propria', 'sei')];
  const end = now + hours * HOUR;
  const streak = new Map<string, number>();
  let tried = 0;
  let nextSweep = now;
  for (let step = 0; now < end; step++, now += 1_000) {
    for (let i = 0; i < addresses; i++) {
      const address = `10.0.0.${i}`;
      if (ownRoom && (streak.get(address) ?? 0) >= 3) {
        const isIn = await gate.check(own, 'sei', address).then(() => true, () => false);
        if (!isIn) continue;
        streak.set(address, 0);
      }
      const error: unknown = await gate.check(target, `chute ${step}`, address).catch((reason: unknown) => reason);
      if (!(error instanceof AppError) || error.code !== 'WRONG_PASSWORD') continue;
      tried += 1;
      streak.set(address, (streak.get(address) ?? 0) + 1);
      if (rest > 0 && streak.get(address)! % 9 === 0) now += rest;
    }
    if (now >= nextSweep) {
      gate.sweep();
      nextSweep = now + HOUR / 6;
    }
  }
  return tried;
}

it('em um dia, um endereço testa poucas senhas, insistindo ou descansando entre as levas', async () => {
  expect(await guesses(1, 24)).toBeLessThan(400);
  expect(await guesses(1, 24, { rest: HOUR / 4 })).toBeLessThan(400);
  expect(await guesses(1, 24, { rest: HOUR + 1 })).toBeLessThan(400);
});

it('acertar a senha da própria sala não devolve chutes na alheia', async () => {
  expect(await guesses(1, 24, { ownRoom: true })).toBeLessThan(400);
});

it('muitos endereços juntos não cobrem nem um terço das senhas de quatro números em um dia', async () => {
  expect(await guesses(60, 4, { ownRoom: true })).toBeLessThan(10_000 / 3 / 6 + 30);
});

it('quem errou e acertou volta a ter crédito naquela sala', async () => {
  const gate = new PasswordGate(1);
  const room = roomWith('sala', 'mar aberto');
  for (let i = 0; i < 6; i++) {
    for (let miss = 0; miss < 2; miss++) await expect(gate.check(room, 'errei', 'casa')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    await gate.check(room, 'mar aberto', 'casa');
    now += 60_000;
  }
});
