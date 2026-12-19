import { BRAND } from '@rota/shared';

/** Marca em duas placas de rua empilhadas. Escala pelo font-size de quem usa. */
export function Logo({ className = '' }: { className?: string }) {
  const [first, second] = BRAND.logoLines;
  return (
    <span className={`inline-flex flex-col items-start leading-none font-extrabold ${className}`}>
      <span className="sr-only">{BRAND.name}</span>
      <span aria-hidden="true" className="placa relative z-10 px-[0.75em] py-[0.42em] text-[0.56em] tracking-tight">
        {first}
      </span>
      <span aria-hidden="true" className="placa -mt-[0.1em] ml-[0.42em] px-[0.55em] py-[0.34em] tracking-tight">
        {second}
      </span>
    </span>
  );
}
