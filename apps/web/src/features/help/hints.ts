import { BRAND, type Ruleset } from '@rota/shared';
import { browserStore } from '../../services/storage';

/** Situações explicadas uma vez a quem nunca passou por elas. As chaves não mudam: são o que o navegador lembra. */
export type HintId = 'compra' | 'leilao' | 'detencao' | 'divida' | 'construir';

const PREFIX = `${BRAND.storagePrefix}:dica:`;
const OFF_KEY = `${PREFIX}desligadas`;

export function hintText(id: HintId, { auctionOnDecline, buildRule }: Ruleset): string {
  switch (id) {
    case 'compra':
      return auctionOnDecline
        ? 'Comprar ou recusar. Se você recusar, o título vai a leilão, e você ainda pode dar lances.'
        : 'Comprar ou recusar. Se você recusar, o título continua livre para quem parar aqui depois.';
    case 'leilao':
      return 'Todos disputam ao mesmo tempo. Cada lance garante mais alguns segundos, e vence o maior.';
    case 'detencao':
      return 'Aqui você continua recebendo aluguel. Às vezes compensa esperar uma dupla em vez de pagar.';
    case 'divida':
      return 'Nada foi cobrado ainda. Escolha acima o que vender ou hipotecar, negocie, ou deixe o jogo resolver por você.';
    case 'construir':
      return buildRule === 'FULL_GROUP'
        ? 'Você tem um grupo completo. Construir nele é o que mais aumenta o aluguel.'
        : 'Construir é o que mais aumenta o aluguel. O salto maior está na terceira casa.';
  }
}

/** Sem armazenamento (navegação restrita), nenhuma dica: repetir a mesma em toda jogada seria pior. */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Diz se a dica deve aparecer agora, e a partir daí ela conta como vista. */
export function takeHint(id: HintId, store: Pick<Storage, 'getItem' | 'setItem'> | null = storage()): boolean {
  if (!store || store.getItem(OFF_KEY) !== null || store.getItem(PREFIX + id) !== null) return false;
  try {
    store.setItem(PREFIX + id, 'vista');
    return true;
  } catch {
    return false;
  }
}

export const turnHintsOff = (): void => browserStore.set(OFF_KEY, 'sim');

/** Pedido de quem quer vê-las de novo. */
export function resetHints(): void {
  for (const key of browserStore.keys()) if (key.startsWith(PREFIX)) browserStore.remove(key);
}
