import { memo } from 'react';

/** Três distâncias, do céu à calçada. Tudo tom sobre tom, em cada hora do dia: o texto claro por cima continua legível. */
const FAR = 'var(--longe)';
const NEAR = 'var(--perto)';
const LIGHT = 'var(--luz)';

/** Na mesa, a hora passa com as rodadas. */
export type Hour = 'dia' | 'tarde' | 'noite';

/** Longe do nome de quem joga e do "?", e sem brilho: é cenário. */
const STARS = [[40, 60], [92, 132], [130, 44], [178, 96], [232, 30], [66, 214], [156, 188], [420, 38], [382, 96], [548, 96], [470, 206], [566, 226], [404, 252], [206, 262], [30, 296], [530, 296]] as const;
/** Uma ou duas janelas acesas em cada marco. */
const WINDOWS = [[27, 413], [67, 413], [117, 344], [174, 376], [214, 376], [232, 416], [465, 389], [482, 389], [506, 389], [560, 352], [560, 372], [570, 344], [570, 390]] as const;

/** Uma araucária, com a copa virada para cima. */
function Araucaria({ x, height }: { x: number; height: number }) {
  const top = 430 - height;
  return (
    <path
      d={`M${x - 2} 430V${top + 8}h4V430zM${x - 24} ${top}c2 9 12 14 24 14s22-5 24-14c-5 5-12 6-17 5-1-4-4-6-7-6s-6 2-7 6c-5 1-12 0-17-5zM${x - 13} ${top + 20}c3 6 8 8 13 8s10-2 13-8c-4 3-22 3-26 0z`}
    />
  );
}

/**
 * O centro da mesa: um cartão-postal da própria rota. Da esquerda para a direita, um marco de cada grupo, na ordem em
 * que se passa por eles: o mercado de Belém, o farol de Salvador, a igreja de Olinda, a jangada e os coqueiros do Ceará,
 * a capela da Pampulha, as araucárias do Sul, o Pão de Açúcar com o MASP e a praça de Brasília. Embaixo, a calçada que
 * cada pessoa escolhe nas preferências.
 */
export const Panorama = memo(function Panorama({ hour = 'dia' }: { hour?: Hour }) {
  return (
    <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMax slice" className="panorama absolute inset-0 size-full" data-hora={hour} aria-hidden="true">
      <defs>
        <linearGradient id="ceu" x2="0" y2="1">
          <stop offset="0.1" stopColor="var(--ceu-alto)" />
          <stop offset="0.8" stopColor="var(--ceu-baixo)" />
        </linearGradient>
      </defs>
      <rect width="600" height="600" fill="url(#ceu)" />
      <g className="panorama-noite" fill="#dfe8ff">
        {STARS.map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1.3} opacity={i % 2 === 0 ? 0.9 : 0.6} />
        ))}
        <path d="M508 118a30 30 0 1 0 27 43 25 25 0 0 1-27-43z" />
      </g>
      <g transform="translate(0 46)">
      <circle cx="318" cy="430" r="112" fill="var(--halo)" opacity="0.55" />
      <circle cx="318" cy="430" r="74" fill="var(--sol)" />

      {/* Ao longe: as dunas, a serra e o Pão de Açúcar com o bondinho. */}
      <g fill={FAR}>
        <path d="M0 430v-26c30-14 62-16 92-4 28 11 60 12 92 2 40-12 74-6 104 6 30 10 66 8 96-4 18-7 34-10 50-4v30z" />
        <path d="M424 430c16-10 20-26 28-62 7-32 16-52 30-52 15 0 24 22 32 54 5 20 10 30 20 34 14-10 34-14 66-10v36z" />
      </g>
      <path d="M482 317L566 394" stroke={LIGHT} strokeWidth="1.500" />
      <rect x="519" y="354" width="11" height="8" rx="2" fill={LIGHT} />

      <g fill={NEAR}>
        {/* Belém */}
        <path d="M6 430v-30h8v-14l6-16 6 16v14h16v-10l8-8 8 8v10h14v-14l6-16 6 16v44z" />
        {/* Salvador */}
        <path d="M100 430v-16h10l4-74h16l4 74h12v16zM112 338v-5h20v5zM115 331v-11h14v11zM114 319c1-7 4-11 8-11s7 4 8 11z" />
        {/* Olinda */}
        <path d="M168 430v-66h2c0-8 3-13 6-15 3 2 6 7 6 15h2v12c5-1 8-5 12-12 4 7 7 11 12 12v-12h2c0-8 3-13 6-15 3 2 6 7 6 15h2v66zM224 430v-27l10-9 10 9v27z" />
        {/* Ceará e Rio Grande do Norte: os coqueiros se dobram com o vento. */}
        <path d="M278 430c2-26 0-44-7-60l4-2c8 17 10 36 8 62zM272 369c-9-7-20-6-27 4 9-3 17-3 24 0-8 1-13 6-15 15 5-6 11-9 18-11 0 7 2 12 7 17 0-7 0-13-2-18 7 1 12 5 15 11 0-9-4-15-11-18 7-2 13-1 19 3-5-9-16-13-28-3z" />
        {/* Belo Horizonte */}
        <path d="M306 430c1-16 5-25 11-25s10 9 11 25zM326 430c1-30 8-46 17-46s16 16 17 46zM358 430c1-14 4-21 9-21s8 7 9 21zM298 430v-46h5v46z" />
        {/* Sul */}
        <Araucaria x={404} height={92} />
        <Araucaria x={434} height={66} />
        {/* São Paulo */}
        <path d="M456 382h68v18h-68zM462 400h7v30h-7zM511 400h7v30h-7z" />
        {/* Brasília */}
        <path d="M532 430v-10h66v10zM558 420v-82h7v82zM568 420v-82h7v82zM565 382h3v7h-3zM535 420c1-9 6-14 11-14s10 5 11 14zM578 407h20c-1 8-5 13-10 13s-9-5-10-13z" />
      </g>
      {/* Portas, faixas e janelas: o que faz cada marco ser reconhecido de perto. */}
      <g fill={FAR}>
        <path d="M46 430v-12a4 4 0 0 1 8 0v12zM26 412h6v7h-6zM66 412h6v7h-6z" />
        <path d="M112 372h20l1 12h-22zM110 396h24l1 12h-26z" />
        <path d="M191 430v-18a5 5 0 0 1 10 0v18zM173 374h6v9h-6zM213 374h6v9h-6zM231 414h6v9h-6z" />
        <path d="M338 430v-22a5 5 0 0 1 10 0v22z" />
        <path d="M460 387h60v3h-60zM460 393h60v3h-60z" />
      </g>

      <g className="panorama-noite" fill="#f5b82e">
        {WINDOWS.map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M${x} ${y}h4v5h-4z`} />
        ))}
      </g>

      {/* O mar, com a jangada, e o meio-fio da calçada. */}
      <rect y="430" width="600" height="44" fill="var(--mar)" />
      <path d="M22 446h38M140 458h26M170 444h30M352 456h44M424 444h28M486 460h36M546 446h32M300 448h18" stroke={FAR} strokeWidth="2" strokeLinecap="round" />
      <g fill={LIGHT}>
        <path d="M76 458c0-22 9-38 26-46-4 14-3 30 4 44z" />
        <path d="M62 460h54c-2 6-6 8-11 8H73c-6 0-9-2-11-8z" />
      </g>
      </g>
      <rect y="516" width="600" height="84" fill="#1f4fd8" />
      {/* Reduzida, para o desenho caber inteiro na faixa. */}
      <rect width="1000" height="140" fill="url(#motivo-calcada)" transform="translate(0 516) scale(0.6)" />
      {/* A calçada escurece junto, sem mudar o desenho que cada pessoa escolheu. */}
      <rect y="516" width="600" height="84" fill="var(--sombra)" />
      <rect y="515" width="600" height="3" fill={LIGHT} opacity="0.7" />
    </svg>
  );
});
