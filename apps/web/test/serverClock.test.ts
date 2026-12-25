import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ServerClock } from '../src/services/serverClock';

describe('a hora do servidor', () => {
  it('uma mensagem atrasada não mexe no relógio', () => {
    const clock = new ServerClock();
    clock.hear(5_000, 50);
    expect(clock.offset).toBe(4_950);
    // Saiu do servidor em 6.000 (1.000 daqui) e ficou dois segundos presa na rede.
    clock.hear(6_000, 3_000);
    expect(clock.offset).toBe(4_950);
  });

  it('uma pergunta com resposta rápida acerta por no máximo metade da ida e volta', () => {
    const clock = new ServerClock();
    clock.hear(5_000, 300);
    // Hora certa: 5.000 à frente. A ida levou 10 ms, e a volta, 30.
    clock.measure(1_000, 6_010, 1_040);
    expect(Math.abs(clock.offset - 5_000)).toBeLessThanOrEqual(20);
    // Uma pergunta lenta depois não estraga o que já se sabe.
    clock.measure(2_000, 7_900, 4_000);
    expect(Math.abs(clock.offset - 5_000)).toBeLessThanOrEqual(20);
  });

  it('se alguém acerta um dos relógios, a próxima pergunta refaz a conta', () => {
    const clock = new ServerClock();
    clock.measure(1_000, 1_010, 1_020);
    // O aparelho foi adiantado em uma hora; depois, atrasado em duas.
    clock.measure(3_602_000, 2_010, 3_602_020);
    expect(clock.offset).toBe(-3_600_000);
    clock.measure(-3_595_000, 5_010, -3_594_980);
    expect(clock.offset).toBe(3_600_000);
  });

  it('com qualquer rede, o erro nunca passa de metade da melhor ida e volta', () => {
    const delay = fc.integer({ min: 0, max: 5_000 });
    fc.assert(
      fc.property(fc.integer({ min: -1e7, max: 1e7 }), fc.array(fc.tuple(delay, delay, fc.boolean()), { minLength: 1, maxLength: 30 }), (truth, trips) => {
        const clock = new ServerClock();
        let now = 0;
        let best = Infinity;
        for (const [out, back, isAnswer] of trips) {
          const server = now + out + truth;
          if (isAnswer) {
            clock.measure(now, server, now + out + back);
            best = Math.min(best, out + back);
          } else clock.hear(server, now + out + back);
          now += out + back + 100;
          if (best < Infinity) expect(Math.abs(clock.offset - truth)).toBeLessThanOrEqual(best / 2);
        }
      }),
    );
  });
});
