import { hotelsOf, housesOf } from '@rota/game-engine';

/** Casa: telhado de barro de duas águas, baixa. Hotel: torre dourada, mais alta, que cabe na faixa da casa. */
export function HouseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <path d="M3 7.500h10v7H3z" fill="#fffdf7" stroke="#14213d" strokeWidth="1.500" strokeLinejoin="round" />
      <path d="M8 1.500L15 8H1z" fill="#d9482e" stroke="#14213d" strokeWidth="1.500" strokeLinejoin="round" />
      <path d="M6.500 10.500h3v4h-3z" fill="#14213d" />
    </svg>
  );
}

export function HotelIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 22 18" className={className} aria-hidden="true">
      <path d="M3 17V6h4V1.500h8V6h4v11z" fill="#f5b82e" stroke="#14213d" strokeWidth="1.500" strokeLinejoin="round" />
      <path d="M9.500 4.500h1v2h-1zM12 4.500h1v2h-1zM5.500 9h1.500v2H5.500zM15 9h1.500v2H15zM9.500 8.500h1v2h-1zM12 8.500h1v2h-1z" fill="#14213d" />
      <path d="M8.500 12.500h5V17h-5z" fill="#d9482e" stroke="#14213d" />
    </svg>
  );
}

export function buildingLabel(level: number): string {
  if (hotelsOf(level)) return '1 hotel';
  const houses = housesOf(level);
  if (houses === 0) return 'sem construções';
  return houses === 1 ? '1 casa' : `${houses} casas`;
}

export function Buildings({ level, size }: { level: number; size: string }) {
  if (hotelsOf(level)) {
    return (
      <span style={{ display: 'flex', height: size }}>
        <HotelIcon className="h-full w-auto" />
      </span>
    );
  }
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center' }}>
      {Array.from({ length: housesOf(level) }, (_, i) => (
        <span key={i} style={{ width: size, height: size }}>
          <HouseIcon className="size-full" />
        </span>
      ))}
    </span>
  );
}
