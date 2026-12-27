import type { Hour } from '../../components/art/Panorama';

/** Quantas rodadas dura cada hora: uma partida comum vê dois ou três dias passarem. */
const HOURS: readonly [Hour, number][] = [
  ['dia', 9],
  ['tarde', 4],
  ['noite', 6],
];
const DAY = HOURS.reduce((sum, [, rounds]) => sum + rounds, 0);

/** A hora do cenário. Sai do turno, e não do relógio: todos na mesa veem a mesma, e o replay também. */
export function hourOf(turn: number, seats: number): Hour {
  let round = Math.floor(Math.max(0, turn - 1) / seats) % DAY;
  for (const [hour, rounds] of HOURS) {
    if (round < rounds) return hour;
    round -= rounds;
  }
  return 'dia';
}
