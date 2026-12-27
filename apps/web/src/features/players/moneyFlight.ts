import type { Money } from '@rota/shared';

const FLIGHT_MS = 720;
const BETWEEN_MS = 70;
const MOST_NOTES = 5;
/** Pontos da curva. Com menos, ela vira uma linha quebrada. */
const STEPS = 10;

/** Uma cédula até 25 mil, e mais uma cada vez que o valor dobra: um aluguel de hotel se percebe antes de ler o número. */
export function notesFor(amount: Money): number {
  return Math.min(MOST_NOTES, Math.max(1, 1 + Math.floor(Math.log2(amount / 25_000))));
}

const centerOf = (name: 'jogador' | 'peao', player: string): { x: number; y: number } | null => {
  // Apelido é texto livre: comparar em vez de montar um seletor com ele.
  const found = [...document.querySelectorAll<HTMLElement>(`[data-${name}]`)].find((element) => element.dataset[name] === player);
  const box = found?.getBoundingClientRect();
  return box && box.width > 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
};

/**
 * O dinheiro sai do peão de quem paga, que está em cima do motivo, e vai até o cartão de quem recebe. É só enfeite:
 * o valor está no cartão e no aviso, e a jogada não espera por ele. Fora do React porque nada na tela depende disto.
 */
export function flyMoney(payer: string, receiver: string, amount: Money, speed: number): void {
  const from = centerOf('peao', payer) ?? centerOf('jogador', payer);
  const to = centerOf('jogador', receiver);
  if (!from || !to) return;
  // A curva passa por cima da linha reta, mais alta quanto maior o caminho, sem sair pelo topo da tela.
  const bend = { x: (from.x + to.x) / 2, y: Math.max(12, Math.min(from.y, to.y) - Math.hypot(to.x - from.x, to.y - from.y) * 0.18) };
  const at = (t: number): string => {
    const along = (a: number, b: number, c: number): number => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c;
    return `translate(${along(from.x, bend.x, to.x)}px, ${along(from.y, bend.y, to.y)}px)`;
  };
  const layer = document.createElement('div');
  layer.className = 'cedulas';
  layer.setAttribute('aria-hidden', 'true');
  const flights = Array.from({ length: notesFor(amount) }, (_, i) => {
    const note = document.createElement('span');
    note.className = 'cedula';
    layer.append(note);
    const tilt = (i % 2 === 0 ? 1 : -1) * (8 + 5 * i);
    const frames = Array.from({ length: STEPS + 1 }, (_step, step) => {
      const t = step / STEPS;
      return { transform: `${at(t)} rotate(${tilt * (1 - 2 * t)}deg) scale(${1 - 0.35 * t})`, opacity: step === 0 || step === STEPS ? 0 : 1 };
    });
    return { note, frames, delay: (i * BETWEEN_MS) / speed };
  });
  document.body.append(layer);
  const running = flights.map(({ note, frames, delay }) => note.animate(frames, { duration: FLIGHT_MS / speed, delay, easing: 'ease-in-out', fill: 'both' }).finished);
  void Promise.allSettled(running).then(() => layer.remove());
}
