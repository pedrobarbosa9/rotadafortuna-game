import type { BoardSpace } from '@rota/shared';
import {
  Bike,
  Clover,
  CloudLightning,
  Droplets,
  HandCoins,
  RadioTower,
  ReceiptText,
  Ship,
  Truck,
  Zap,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';
import { createElement } from 'react';

const COMPANY_ICONS: Record<string, LucideIcon> = {
  saci: Bike,
  boitata: Zap,
  uirapuru: RadioTower,
  iara: Droplets,
  boto: Ship,
  curupira: Truck,
};

export const DECK_ICONS = { OPORTUNIDADE: Clover, CONTRATEMPO: CloudLightning };
export const DECK_COLORS = { OPORTUNIDADE: '#0b7a56', CONTRATEMPO: '#b5341d' };
export const DECK_NAMES = { OPORTUNIDADE: 'Oportunidade', CONTRATEMPO: 'Contratempo' };

export function CompanyIcon({ id, ...props }: LucideProps & { id: string }) {
  return createElement(COMPANY_ICONS[id] ?? Truck, { ...props, 'aria-hidden': true });
}

export function iconOf(space: BoardSpace): { Icon: LucideIcon; color: string } | null {
  switch (space.kind) {
    case 'COMPANY':
      return { Icon: COMPANY_ICONS[space.propertyId] ?? Truck, color: '#14213d' };
    case 'EVENT':
      return { Icon: DECK_ICONS[space.deck], color: DECK_COLORS[space.deck] };
    case 'TAX':
      return { Icon: ReceiptText, color: '#b5341d' };
    case 'BONUS':
      return { Icon: HandCoins, color: '#0b7a56' };
    default:
      return null;
  }
}
