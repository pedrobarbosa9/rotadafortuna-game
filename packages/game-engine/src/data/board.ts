import type { BoardSpace } from '@rota/shared';
import { getTitle } from './titles';

export const BOARD_SIZE = 40;
export const START_POSITION = 0;
export const JAIL_POSITION = 10;
export const FREE_POSITION = 20;

type SpaceDraft =
  | { kind: 'START' | 'JAIL' | 'FREE' | 'GO_TO_JAIL' | 'TAX' | 'BONUS'; id: string; name: string }
  | { kind: 'TITLE'; id: string }
  | { kind: 'EVENT'; id: string; name: string; deck: 'OPORTUNIDADE' | 'CONTRATEMPO' };

const title = (id: string): SpaceDraft => ({ kind: 'TITLE', id });
const opportunity = (n: number): SpaceDraft => ({
  kind: 'EVENT',
  id: `oportunidade-${n}`,
  name: 'Oportunidade',
  deck: 'OPORTUNIDADE',
});
const setback = (n: number): SpaceDraft => ({
  kind: 'EVENT',
  id: `contratempo-${n}`,
  name: 'Contratempo',
  deck: 'CONTRATEMPO',
});

/** O percurso, na ordem em que os peões andam (sentido horário). */
const ROUTE: SpaceDraft[] = [
  // Lado 1 (0 a 9)
  { kind: 'START', id: 'inicio', name: 'Início' },
  title('cidade-velha'),
  opportunity(1),
  title('umarizal'),
  title('saci'),
  title('pelourinho'),
  { kind: 'BONUS', id: 'restituicao', name: 'Restituição' },
  title('rio-vermelho'),
  title('boitata'),
  title('barra'),
  // Lado 2 (10 a 19)
  { kind: 'JAIL', id: 'detencao', name: 'Detenção' },
  title('recife-antigo'),
  setback(1),
  title('alto-da-se'),
  title('uirapuru'),
  title('boa-viagem'),
  title('praia-de-iracema'),
  title('ponta-negra'),
  opportunity(2),
  title('meireles'),
  // Lado 3 (20 a 29)
  { kind: 'FREE', id: 'praca-livre', name: 'Praça Livre' },
  title('santa-tereza'),
  setback(2),
  title('pampulha'),
  title('savassi'),
  title('largo-da-ordem'),
  title('iara'),
  title('bom-fim'),
  opportunity(3),
  title('batel'),
  // Lado 4 (30 a 39)
  { kind: 'GO_TO_JAIL', id: 'va-para-detencao', name: 'Vá para Detenção' },
  title('moinhos-de-vento'),
  title('boto'),
  title('vila-madalena'),
  setback(3),
  title('urca'),
  title('curupira'),
  title('asa-sul'),
  { kind: 'TAX', id: 'malha-fina', name: 'Malha Fina' },
  title('lago-sul'),
];

export const BOARD: readonly BoardSpace[] = ROUTE.map((space, position): BoardSpace => {
  if (space.kind === 'TITLE') {
    const { kind, id, name } = getTitle(space.id);
    return { position, id, name, kind, propertyId: id };
  }
  return { position, ...space };
});

export function getSpace(position: number): BoardSpace {
  const space = BOARD[position];
  if (!space) throw new Error(`Posição fora do tabuleiro: ${position}`);
  return space;
}

export function positionOf(spaceId: string): number {
  const space = BOARD.find((candidate) => candidate.id === spaceId);
  if (!space) throw new Error(`Casa desconhecida: ${spaceId}`);
  return space.position;
}

/** Primeira empresa à frente da posição informada, dando a volta se preciso. */
export function nextCompanyPosition(from: number): number {
  for (let step = 1; step <= BOARD_SIZE; step++) {
    const position = (from + step) % BOARD_SIZE;
    if (getSpace(position).kind === 'COMPANY') return position;
  }
  throw new Error('O tabuleiro não tem empresas.');
}
