import { BRAND, type PlayerColor } from '@rota/shared';
import { PLAYER_HEX } from '../../components/art/palette';
import type { ResultSummary } from './resultText';

export const IMAGE_WIDTH = 1080;
const MARGIN = 80;
const SANS = '"Gabarito Variable", system-ui, sans-serif';
const CONDENSED = '"Sofia Sans Condensed Variable", "Arial Narrow", sans-serif';
const COLORS = { mesa: '#0f2346', cobalto: '#1f4fd8', ouro: '#f5b82e', papel: '#fffdf7', tinta: '#14213d', media: '#4d5a78', sombra: '#ece7da' };

export interface ResultArt {
  summary: ResultSummary;
  colors: Record<string, PlayerColor>;
  /** O desenho do peão de quem venceu, como está na tela. */
  pawn: SVGSVGElement | null;
}

/** Desenha o resultado no próprio navegador. Nada é enviado: a imagem só sai daqui se a pessoa a compartilhar. */
export async function drawResult(canvas: HTMLCanvasElement, { summary, colors, pawn }: ResultArt): Promise<void> {
  // Sem esperar, o primeiro desenho sairia com a letra padrão do aparelho.
  await Promise.all([document.fonts.load(`800 80px ${SANS}`), document.fonts.load(`700 40px ${CONDENSED}`)]).catch(() => undefined);
  const figure = pawn ? await toImage(pawn).catch(() => null) : null;
  const context = canvas.getContext('2d')!;
  const rowHeight = 66;
  const top = 650;
  const momentFont = `500 32px ${SANS}`;
  const moments = summary.moments.map((moment) => wrap(context, moment, IMAGE_WIDTH - 2 * MARGIN - 40, momentFont));
  const firstMoment = top + summary.standings.length * rowHeight + 82;
  canvas.width = IMAGE_WIDTH;
  // A altura acompanha o que há para contar: uma partida curta não deixa um vazio embaixo.
  canvas.height = firstMoment + moments.reduce((sum, lines) => sum + lines.length * 42 + 10, 0) + 24;
  const text = (value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left'): void => {
    context.font = font;
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  };
  const box = (x: number, y: number, width: number, height: number, radius: number, color: string): void => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fill();
  };

  context.fillStyle = COLORS.mesa;
  context.fillRect(0, 0, IMAGE_WIDTH, canvas.height);
  context.fillStyle = COLORS.ouro;
  context.fillRect(0, 0, IMAGE_WIDTH, 18);
  text(BRAND.name, IMAGE_WIDTH / 2, 104, `800 50px ${SANS}`, COLORS.ouro, 'center');
  if (figure) {
    // O contorno do peão é escuro: precisa de um fundo claro para aparecer.
    context.fillStyle = COLORS.papel;
    context.beginPath();
    context.arc(IMAGE_WIDTH / 2, 264, 128, 0, 2 * Math.PI);
    context.fill();
    context.drawImage(figure, IMAGE_WIDTH / 2 - 88, 168, 176, 176);
  }

  const headlineSize = fittingSize(context, summary.headline, IMAGE_WIDTH - 2 * MARGIN - 80, 92, 800);
  box(MARGIN, 416, IMAGE_WIDTH - 2 * MARGIN, 140, 28, COLORS.cobalto);
  text(summary.headline, IMAGE_WIDTH / 2, 416 + 70 + headlineSize * 0.35, `800 ${headlineSize}px ${SANS}`, COLORS.papel, 'center');
  text(summary.detail, IMAGE_WIDTH / 2, 610, `500 ${fittingSize(context, summary.detail, IMAGE_WIDTH - 2 * MARGIN, 34, 500)}px ${SANS}`, COLORS.papel, 'center');

  box(MARGIN, top, IMAGE_WIDTH - 2 * MARGIN, summary.standings.length * rowHeight + 24, 24, COLORS.papel);
  for (const [i, { id, place, name, outcome }] of summary.standings.entries()) {
    const baseline = top + 12 + i * rowHeight + 45;
    if (i > 0) {
      context.fillStyle = COLORS.sombra;
      context.fillRect(MARGIN + 28, top + 12 + i * rowHeight, IMAGE_WIDTH - 2 * MARGIN - 56, 2);
    }
    text(`${place}º`, MARGIN + 36, baseline, `800 36px ${SANS}`, COLORS.media);
    context.fillStyle = PLAYER_HEX[colors[id] ?? 'celeste'];
    context.beginPath();
    context.arc(MARGIN + 124, baseline - 12, 16, 0, 2 * Math.PI);
    context.fill();
    context.lineWidth = 4;
    context.strokeStyle = COLORS.tinta;
    context.stroke();
    text(name, MARGIN + 160, baseline, `700 38px ${SANS}`, COLORS.tinta);
    text(outcome, IMAGE_WIDTH - MARGIN - 36, baseline, `700 42px ${CONDENSED}`, COLORS.tinta, 'right');
  }

  let line = firstMoment;
  for (const lines of moments) {
    for (const [i, part] of lines.entries()) {
      if (i === 0) text('•', MARGIN, line, `800 32px ${SANS}`, COLORS.ouro);
      text(part, MARGIN + 34, line, momentFont, COLORS.papel);
      line += 42;
    }
    line += 10;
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
