import { BRAND } from '@rota/shared';
import { Heart } from 'lucide-react';

/** Outra aba, sem contar de onde a pessoa veio: o endereço da mesa não sai daqui. */
const OUTSIDE = { href: BRAND.donationUrl, target: '_blank', rel: 'noopener noreferrer' };
const NewTab = () => <span className="sr-only"> (abre em outra aba)</span>;

/** No canto da página inicial. */
export function DonationCorner({ className }: { className: string }) {
  return (
    <a {...OUTSIDE} className={`flex min-h-11 items-center gap-2 leading-tight ${className}`}>
      <Heart className="size-5 shrink-0 fill-coral text-tinta" aria-hidden="true" />
      <span>
        <span className="block text-sm font-bold underline underline-offset-2">Apoiar o jogo</span>
        <span className="block text-xs font-semibold">doação opcional</span>
      </span>
      <NewTab />
    </a>
  );
}

/** No fim da partida, depois de tudo que se pode fazer ali. */
export function DonationLine({ className }: { className: string }) {
  return (
    <div className={className}>
      <a {...OUTSIDE} className="inline-flex min-h-11 items-center gap-1.5 font-bold underline underline-offset-2">
        <Heart className="size-4 shrink-0" aria-hidden="true" />
        <span>
          Gostou do jogo? Apoie com uma doação
          <NewTab />
        </span>
      </a>
      <p>É opcional e não muda nada nas partidas.</p>
    </div>
  );
}
