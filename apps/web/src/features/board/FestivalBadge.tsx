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
