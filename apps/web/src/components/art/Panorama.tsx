import { Fragment, memo } from 'react';
import { LANDMARKS } from './landmarks';

/** Três distâncias, do céu à calçada. Tudo tom sobre tom, em cada hora do dia: o texto claro por cima continua legível. */
const FAR = 'var(--longe)';
const NEAR = 'var(--perto)';
const LIGHT = 'var(--luz)';

/** Na mesa, a hora passa com as rodadas. */
export type Hour = 'dia' | 'tarde' | 'noite';

const marks = Object.entries(LANDMARKS);

/** Longe do nome de quem joga e do "?", e sem brilho: é cenário. */
const STARS = [[40, 60], [92, 132], [130, 44], [178, 96], [232, 30], [66, 214], [156, 188], [420, 38], [382, 96], [548, 96], [470, 206], [566, 226], [404, 252], [206, 262], [30, 296], [530, 296]] as const;
/** Uma ou duas janelas acesas em cada marco. */
const WINDOWS = [[27, 413], [67, 413], [117, 344], [174, 376], [214, 376], [232, 416], [465, 389], [482, 389], [506, 389], [560, 352], [560, 372], [570, 344], [570, 390]] as const;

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
        <path d="M0 430v-26c30-14 62-16 92-4 28 11 60 12 92 2 40-12 74-6 104 6 30 10 66 8 96-4 18-7 34-10 50-4v30zM534 404c14-10 34-14 66-10v36h-66z" />
        {marks.map(([id, { back }]) => (
          <Fragment key={id}>{back}</Fragment>
        ))}
      </g>
      <path d="M482 317L566 394" stroke={LIGHT} strokeWidth="1.500" />
      <rect x="519" y="354" width="11" height="8" rx="2" fill={LIGHT} />

      <g fill={NEAR}>
        {marks.map(([id, { body }]) => (
          <Fragment key={id}>{body}</Fragment>
        ))}
      </g>
      <g fill={FAR}>
        {marks.map(([id, { details }]) => (
          <Fragment key={id}>{details}</Fragment>
        ))}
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
