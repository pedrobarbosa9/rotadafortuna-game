const COLORS = ['#ee5a3a', '#f5b82e', '#1f4fd8', '#0f8a5f', '#d6418f'];

/** O varal da Praça Livre, de um lado ao outro da casa: avisa de onde a festa sai. */
export function LongBunting({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 11" className={className} aria-hidden="true">
      <path d="M0 1q40 5 80 0" fill="none" stroke="#14213d" strokeWidth="1" />
      {COLORS.map((color, i) => {
        // As do meio ficam mais baixas, na curva do varal.
        const x = 4 + i * 16;
        const y = [1.6, 2.7, 3, 2.7, 1.6][i]!;
        return <path key={color} d={`M${x} ${y}h8v7l-4-2.200-4 2.200z`} fill={color} />;
      })}
    </svg>
  );
}

/** Bandeirinhas e o "2×": a festa se reconhece pelo desenho e pelo número, e não por uma cor. */
export function FestivalBadge() {
  return (
    <span className="selo-festa" aria-hidden="true">
      <svg viewBox="0 0 36 12">
        <path d="M0 1.500q18 4 36 0" fill="none" stroke="#14213d" strokeWidth="1.200" />
        <path d="M2 2h7v9L5.500 8.500 2 11z" fill="#ee5a3a" />
        <path d="M14.500 3h7v9L18 9.500 14.500 12z" fill="#1f4fd8" />
        <path d="M27 2h7v9l-3.500-2.500L27 11z" fill="#0f8a5f" />
      </svg>
      2×
    </span>
  );
}
