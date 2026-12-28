/** Draws a chart from the SVG that the engine writes for it, so that its geometry is decided in one place. */
import { Path2D, type SKRSContext2D } from '@napi-rs/canvas';
import { chartSvg, inkOf, type ChartElement } from '@proscenio/engine';
import { useTypeface, type Families } from './fonts.js';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const unescape = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name]);

const TAG = /<([a-z]+)((?:\s[\w-]+(?:="[^"]*")?)*)>(?:<tspan>([^<]*)<\/tspan>)?/g;

/** The one sentence with every value, which the engine writes for screen readers. */
export const describeChart = (e: ChartElement): string =>
  unescape(/ aria-label="([^"]*)"/.exec(chartSvg(e, inkOf(e), e.w, e.h))?.[1] ?? e.title);

export function drawChart(ctx: SKRSContext2D, e: ChartElement, { body }: Families): void {
  ctx.save();
  ctx.translate(e.x, e.y);
  for (const [, name, written, text = ''] of chartSvg(e, inkOf(e), e.w, e.h).matchAll(TAG)) {
    if (name === 'svg' || name === 'g') continue;
    const values = new Map(
      [...written.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, unescape(value)]),
    );
    const number = (key: string) => Number(values.get(key) ?? 0);
    if (name === 'text') {
      const typeface = { family: body, size: number('font-size'), weight: number('font-weight') || 400 };
      useTypeface(ctx, typeface);
      const content = unescape(text);
      const { width } = ctx.measureText(content);
      const shift = { middle: width / 2, end: width }[values.get('text-anchor') ?? ''] ?? 0;
      ctx.fillStyle = values.get('fill')!;
      ctx.fillText(content, number('x') - shift, number('y'));
      continue;
    }
    const path = shapeOf(name, values, number);
    const [fill, stroke] = [values.get('fill'), values.get('stroke')];
    if (fill && fill !== 'none') {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = number('stroke-width');
      const isRound = values.get('stroke-linecap') === 'round';
      ctx.lineCap = isRound ? 'round' : 'butt';
      ctx.lineJoin = isRound ? 'round' : 'miter';
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

function shapeOf(name: string, values: Map<string, string>, number: (key: string) => number): Path2D {
  if (name === 'path') return new Path2D(values.get('d'));
  const path = new Path2D();
  if (name === 'rect') {
    const [w, h] = [number('width'), number('height')];
    path.roundRect(number('x'), number('y'), w, h, Math.min(number('rx'), w / 2, h / 2));
  } else if (name === 'circle') path.arc(number('cx'), number('cy'), number('r'), 0, Math.PI * 2);
  else if (name === 'line') {
    path.moveTo(number('x1'), number('y1'));
    path.lineTo(number('x2'), number('y2'));
  } else throw new Error(`A chart has "${name}", which nobody here draws`);
  return path;
}
