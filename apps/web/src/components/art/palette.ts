import type { Pawn, PlayerColor } from '@rota/shared';

/** Cor de cada grupo de propriedades. Sempre acompanhada do motivo gráfico. */
export const GROUP_COLORS: Record<string, string> = {
  belem: '#6a3480',
  salvador: '#e0542b',
  'recife-olinda': '#f0b01e',
  'fortaleza-natal': '#149ca0',
  'belo-horizonte': '#8f4526',
  sul: '#2f7d46',
  'rio-sp': '#d43d7c',
  brasilia: '#2450c4',
};

export const PLAYER_HEX: Record<PlayerColor, string> = {
  coral: '#ee5a40',
  ouro: '#f4b01f',
  esmeralda: '#1aa574',
  violeta: '#9063dd',
  celeste: '#35a9e2',
  rosa: '#ea5ba0',
};

export const COLOR_NAMES: Record<PlayerColor, string> = {
  coral: 'Coral',
  ouro: 'Ouro',
  esmeralda: 'Esmeralda',
  violeta: 'Violeta',
  celeste: 'Celeste',
  rosa: 'Rosa',
};

export const PAWN_NAMES: Record<Pawn, string> = {
  capivara: 'Capivara',
  jangada: 'Jangada',
  pipa: 'Pipa',
  filtro: 'Filtro de barro',
  bonde: 'Bonde',
  tucano: 'Tucano',
  jacare: 'Jacaré',
  caju: 'Caju',
  violao: 'Violão',
  cafe: 'Café',
  bola: 'Bola',
  coco: 'Coco',
};
