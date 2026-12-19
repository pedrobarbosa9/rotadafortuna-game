import { hotelsOf, housesOf } from '@rota/game-engine';

/** Casa: telhado de duas águas, baixa. Hotel: torre larga com janelas. */
export function HouseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <path d="M8 1.500L15 8h-2v6.500H3V8H1z" fill="#fffdf7" stroke="#14213d" strokeWidth="1.500" strokeLinejoin="round" />
      <path d="M6.500 10h3v4.500h-3z" fill="#14213d" />
    </svg>
  );
}

export function HotelIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 18" className={className} aria-hidden="true">
      <path d="M2 17V7h8V1.500h14V7h8v10z" fill="#f5b82e" stroke="#14213d" strokeWidth="1.600" strokeLinejoin="round" />
      <path d="M5 10h3v3H5zM26 10h3v3h-3zM13 4.500h3v3h-3zM18 4.500h3v3h-3zM13 10h3v7h5v-7h-3" fill="#14213d" />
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
