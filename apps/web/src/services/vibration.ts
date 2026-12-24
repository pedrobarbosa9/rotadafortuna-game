import { getPreferences } from './preferences';
import type { Sound } from './sound';

/** Milissegundos de vibração e de pausa, alternados. Cada situação tem um ritmo, para distinguir sem olhar. */
const PATTERNS: Partial<Record<Sound, number[]>> = {
  vez: [90],
  leilao: [50, 60, 50],
  divida: [160, 80, 160],
};

/** Navegadores de computador também têm a função, e ela não faz nada: ali a opção só confundiria. */
export const canVibrate = (): boolean => 'vibrate' in navigator && window.matchMedia('(pointer: coarse)').matches;

/**
 * Chama quem largou o celular na mesa. Diferente do som, só quem está com o aparelho percebe, e por isso começa ligada.
 * O navegador ignora o pedido antes do primeiro toque e com a página fora da tela.
 */
export function vibrateFor(sound: Sound | null): void {
  const pattern = sound && PATTERNS[sound];
  if (pattern && getPreferences().vibration && canVibrate()) navigator.vibrate(pattern);
}
