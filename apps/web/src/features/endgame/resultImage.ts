import { BRAND } from '@rota/shared';
import type { ResultSummary } from './resultText';

const IMAGE_WIDTH = 1080;
const MARGIN = 72;
const CENTER = IMAGE_WIDTH / 2;
const SANS = '"Gabarito Variable", system-ui, sans-serif';
const CONDENSED = '"Sofia Sans Condensed Variable", "Arial Narrow", sans-serif';
const COLORS = {
  cobalto: '#1f4fd8',
  fundo: '#1a44ba',
  borda: '#16389b',
  ouro: '#f5b82e',
  lider: '#fbe2a6',
  papel: '#fffdf7',
  tinta: '#14213d',
  media: '#4d5a78',
  sombra: '#ece7da',
};
/** A onda de Copacabana, a mesma do piso da mesa (`floors.tsx`), em um ladrilho de 96 x 40. */
const WAVE = 'M0 8c16 0 16-10 48-10S80 8 96 8v18c-16 0-16-10-48-10S16 26 0 26z';
/** Lugar, giro e cor de cada papel picado. Fixos: a imagem de uma partida é sempre a mesma. */
const CONFETTI: readonly (readonly [x: number, y: number, turn: number, color: string])[] = [
  [96, 236, 20, '#e0542b'], [188, 372, 70, '#f0b01e'], [284, 250, -30, '#2f7d46'], [142, 520, 45, '#d43d7c'], [330, 430, 10, '#149ca0'], [238, 138, -55, '#f5b82e'],
  [984, 236, -20, '#d43d7c'], [892, 372, 60, '#149ca0'], [796, 250, 30, '#f0b01e'], [938, 520, -45, '#e0542b'], [750, 430, -10, '#2f7d46'], [842, 138, 55, '#f0b01e'],
];

export interface ResultArt {
  summary: ResultSummary;
  /** O desenho do peão de cada pessoa, como está na tela. */
  pawns: Record<string, SVGSVGElement | null>;
}

/** Desenha o resultado no próprio navegador, com a cara da tela de fim. Nada é enviado: a imagem só sai daqui se a pessoa a compartilhar. */
export async function drawResult(canvas: HTMLCanvasElement, { summary, pawns }: ResultArt): Promise<void> {
  // Sem esperar, o primeiro desenho sairia com a letra padrão do aparelho.
  await Promise.all([document.fonts.load(`800 80px ${SANS}`), document.fonts.load(`700 40px ${CONDENSED}`)]).catch(() => undefined);
  const figures = Object.fromEntries(
    await Promise.all(Object.entries(pawns).map(async ([id, svg]) => [id, svg ? await toImage(svg).catch(() => null) : null] as const)),
  );
  const context = canvas.getContext('2d')!;
  const rowHeight = 78;
  const top = 740;
  const momentFont = `500 32px ${SANS}`;
  const moments = summary.moments.map((moment) => wrap(context, moment, IMAGE_WIDTH - 2 * MARGIN - 100, momentFont));
  const tableHeight = summary.standings.length * rowHeight;
  const momentsHeight = moments.reduce((sum, lines) => sum + lines.length * 42 + 10, 0);
  const momentsTop = top + tableHeight + 36;
  canvas.width = IMAGE_WIDTH;
  // A altura acompanha o que há para contar: uma partida curta não deixa um vazio embaixo.
  canvas.height = moments.length > 0 ? momentsTop + momentsHeight + 48 + 48 : top + tableHeight + 60;

  const text = (value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left'): void => {
    context.font = font;
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  };
  const box = (x: number, y: number, width: number, height: number, radius: number, color: string | CanvasGradient): void => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fill();
  };
  /** Uma placa de rua esmaltada, como a do logotipo. */
  const plate = (value: string, x: number, y: number, width: number, height: number, size: number): void => {
    const rim = height * 0.09;
    box(x, y + height * 0.07, width, height, height * 0.24, COLORS.borda);
    box(x, y, width, height, height * 0.24, COLORS.cobalto);
    box(x + rim * 0.6, y + rim * 0.6, width - rim * 1.2, height - rim * 1.2, height * 0.19, COLORS.papel);
    box(x + rim * 1.4, y + rim * 1.4, width - rim * 2.8, height - rim * 2.8, height * 0.13, COLORS.cobalto);
    box(x + rim * 1.4, y + rim * 1.4, width - rim * 2.8, height / 2 - rim * 1.4, height * 0.13, 'rgb(255 255 255 / 0.12)');
    text(value, x + width / 2, y + height / 2 + size * 0.35, `800 ${size}px ${SANS}`, COLORS.papel, 'center');
  };

  drawBackdrop(context, canvas.height);

  const [first, second] = BRAND.logoLines;
  plate(second, CENTER - 112, 88, 250, 92, 52);
  plate(first, CENTER - 138, 36, 176, 64, 32);

  const winner = figures[summary.standings[0]!.id];
  if (winner) {
    context.save();
    context.shadowColor = 'rgb(6 15 34 / 0.45)';
    context.shadowBlur = 26;
    context.shadowOffsetY = 14;
    context.drawImage(winner, CENTER - 150, 196, 300, 300);
    context.restore();
  }
  const headlineSize = fittingSize(context, summary.headline, IMAGE_WIDTH - 2 * MARGIN - 130, 92, 800);
  context.font = `800 ${headlineSize}px ${SANS}`;
  const plateWidth = Math.min(IMAGE_WIDTH - 2 * MARGIN, context.measureText(summary.headline).width + 130);
  plate(summary.headline, CENTER - plateWidth / 2, 512, plateWidth, 142, headlineSize);
  text(summary.detail, CENTER, 704, `600 ${fittingSize(context, summary.detail, IMAGE_WIDTH - 2 * MARGIN, 34, 600)}px ${SANS}`, COLORS.papel, 'center');

  // A tabela, no papel com contorno de tinta das escrituras.
  const inner = IMAGE_WIDTH - 2 * MARGIN;
  box(MARGIN - 5, top - 5, inner + 10, tableHeight + 10, 29, COLORS.tinta);
  context.save();
  context.beginPath();
  context.roundRect(MARGIN, top, inner, tableHeight, 24);
  context.clip();
  for (const [i, { id, place, name, outcome }] of summary.standings.entries()) {
    const y = top + i * rowHeight;
    const baseline = y + rowHeight / 2 + 13;
    context.fillStyle = i === 0 ? COLORS.lider : COLORS.papel;
    context.fillRect(MARGIN, y, inner, rowHeight);
    if (i > 0) {
      context.fillStyle = COLORS.sombra;
      context.fillRect(MARGIN, y, inner, 2);
    }
    text(`${place}º`, MARGIN + 32, baseline, `800 38px ${SANS}`, i === 0 ? COLORS.tinta : COLORS.media);
    const figure = figures[id];
    if (figure) context.drawImage(figure, MARGIN + 92, y + 8, 62, 62);
    text(name, MARGIN + 174, baseline, `700 40px ${SANS}`, COLORS.tinta);
    text(outcome, IMAGE_WIDTH - MARGIN - 32, baseline, `700 44px ${CONDENSED}`, COLORS.tinta, 'right');
  }
  context.restore();

  if (moments.length === 0) return;
  // Sobre as ondas, um texto corrido cansaria.
  box(MARGIN, momentsTop, inner, momentsHeight + 48, 24, 'rgb(11 27 74 / 0.62)');
  let line = momentsTop + 56;
  for (const lines of moments) {
    for (const [i, part] of lines.entries()) {
      if (i === 0) text('•', MARGIN + 32, line, `800 32px ${SANS}`, COLORS.ouro);
      text(part, MARGIN + 66, line, momentFont, COLORS.papel);
      line += 42;
    }
    line += 10;
  }
}

/** A calçada, os raios de sol atrás de quem venceu e o papel picado. */
function drawBackdrop(context: CanvasRenderingContext2D, height: number): void {
  context.fillStyle = COLORS.cobalto;
  context.fillRect(0, 0, IMAGE_WIDTH, height);
  const wave = new Path2D(WAVE);
  const scale = 1.7;
  context.fillStyle = COLORS.fundo;
  for (let y = 0; y < height; y += 40 * scale) {
    for (let x = 0; x < IMAGE_WIDTH; x += 96 * scale) {
      context.save();
      context.translate(x, y);
      context.scale(scale, scale);
      context.fill(wave);
      context.restore();
    }
  }
  const sun = { x: CENTER, y: 350, reach: 720 };
  const light = context.createRadialGradient(sun.x, sun.y, 80, sun.x, sun.y, sun.reach);
  light.addColorStop(0, 'rgb(255 255 255 / 0.3)');
  light.addColorStop(1, 'rgb(255 255 255 / 0)');
  context.fillStyle = light;
  for (let ray = 0; ray < 18; ray++) {
    const angle = ((ray * 20 + 5) * Math.PI) / 180;
    context.beginPath();
    context.moveTo(sun.x, sun.y);
    context.arc(sun.x, sun.y, sun.reach, angle, angle + Math.PI / 18);
    context.fill();
  }
  for (const [x, y, turn, color] of CONFETTI) {
    context.save();
    context.translate(x, y);
    context.rotate((turn * Math.PI) / 180);
    context.fillStyle = color;
    context.fillRect(-13, -9, 26, 18);
    context.restore();
  }
}

/** O maior corpo de letra em que o texto cabe na largura. */
function fittingSize(context: CanvasRenderingContext2D, value: string, width: number, size: number, weight: number): number {
  context.font = `${weight} ${size}px ${SANS}`;
  return Math.min(size, Math.floor((size * width) / context.measureText(value).width));
}

function wrap(context: CanvasRenderingContext2D, value: string, width: number, font: string): string[] {
  context.font = font;
  const lines: string[] = [];
  for (const word of value.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && context.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function toImage(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  // Sem medidas próprias, alguns navegadores não desenham um SVG em uma tela.
  copy.setAttribute('width', '480');
  copy.setAttribute('height', '480');
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  return image.decode().then(() => image);
}
