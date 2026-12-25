import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

interface DisclosureProps {
  title: string;
  /** O que há dentro, para ninguém precisar abrir só para descobrir. */
  detail?: string;
  startsOpen?: boolean;
  children: ReactNode;
}

/** Uma parte da tela que só ocupa espaço para quem quer ver. */
export function Disclosure({ title, detail, startsOpen = false, children }: DisclosureProps) {
  return (
    <details className="group mt-4 border-t-2 border-papel-sombra" open={startsOpen}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 pt-1 [&::-webkit-details-marker]:hidden">
        <span className="leading-tight">
          <span className="font-bold">{title}</span>
          {detail && <span className="block text-sm text-tinta-media">{detail}</span>}
        </span>
        <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pb-2">{children}</div>
    </details>
  );
}
