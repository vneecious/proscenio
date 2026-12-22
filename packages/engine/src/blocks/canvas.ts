import { textOn } from '../brand/colors.js';
import { colorOf, MINIMUM_TEXT, type LayoutContext } from '../layout/context.js';
import { polygon, type Point } from '../layout/shapes.js';
import type { Motion, Rect, Side } from '../layout/scene.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';

const DEFAULT_WIDTH = 1136;
const PADDING = 14;

interface CanvasElement extends Partial<Rect> {
  id?: string;
  kind: 'box' | 'ellipse' | 'text' | 'line' | 'arrow' | 'polygon';
  x2?: number;
  y2?: number;
  from?: string;
  to?: string;
  points?: { x: number; y: number }[];
  title?: string;
  text?: string;
  size?: 'small' | 'body' | 'title';
  align?: 'left' | 'center';
  fill?: string;
  stroke?: string;
  weight?: number;
  step?: number;
}
interface CanvasProps {
  width?: number;
  height: number;
  elements: CanvasElement[];
}

const hasArea = ({ kind }: CanvasElement) => kind === 'box' || kind === 'ellipse' || kind === 'text';
const isLine = ({ kind }: CanvasElement) => kind === 'line' || kind === 'arrow';

/** What is missing or out of place in an element, written so that whoever drew it can fix it. */
function* elementProblems(
  e: CanvasElement,
  { width = DEFAULT_WIDTH, height, elements }: CanvasProps,
): Generator<string> {
  const targets = new Set(elements.filter((other) => hasArea(other) && other.id).map(({ id }) => id));
  if (hasArea(e) && [e.x, e.y, e.w, e.h].includes(undefined)) yield 'needs x, y, w and h';
  if (e.kind === 'polygon' && !e.points) yield 'needs points';
  if (isLine(e)) {
    const isConnected = e.from !== undefined && e.to !== undefined;
    if (!isConnected && [e.x, e.y, e.x2, e.y2].includes(undefined))
      yield 'needs from and to, or x, y, x2 and y2';
    for (const id of [e.from, e.to])
      if (id !== undefined && !targets.has(id))
        yield `points at "${id}", which is not an element with an area`;
  }
  const xs = [e.x, e.x2, (e.x ?? 0) + (e.w ?? 0), ...(e.points ?? []).map(({ x }) => x)];
  const ys = [e.y, e.y2, (e.y ?? 0) + (e.h ?? 0), ...(e.points ?? []).map(({ y }) => y)];
  if (Math.max(...xs.map((x) => x ?? 0)) > width || Math.max(...ys.map((y) => y ?? 0)) > height)
    yield `goes out of the drawing area, which is ${width} x ${height}`;
}

/** The sides that face each other, by the direction in which the two boxes are farther apart. */
function facingSides(from: Rect, to: Rect): { from: Side; to: Side } {
  const across = Math.max(to.x - (from.x + from.w), from.x - (to.x + to.w));
  const along = Math.max(to.y - (from.y + from.h), from.y - (to.y + to.h));
  if (across >= along) return to.x >= from.x ? { from: 'right', to: 'left' } : { from: 'left', to: 'right' };
  return to.y >= from.y ? { from: 'bottom', to: 'top' } : { from: 'top', to: 'bottom' };
}

/** A drawing in free positions. Colors and sizes still come from the brand, by name. */
export const canvas: CalculationBlock = {
  about: 'Boxes, ellipses, text, lines, arrows and polygons in free positions',
  reads: ['width', 'height', 'elements'],
  measure({ props, pathOf }, ctx, available) {
    const data = props as unknown as CanvasProps;
    const { width = DEFAULT_WIDTH, height, elements } = data;
    let isValid = true;
    elements.forEach((e, i) => {
      for (const message of elementProblems(e, data)) {
        ctx.problems.push({ target: ctx.pen.address(pathOf(`elements.${e.id ?? i}`)), message });
        isValid = false;
      }
    });
    const scale = Math.min(1, available / width);
    return {
      height: height * scale,
      maxHeight: height * scale,
      draw: (x, y, w) => {
        if (!isValid) return;
        const drawing = new Drawing(elements, x + (w - width * scale) / 2, y, scale, ctx);
        elements.forEach((e, i) => drawing.add(e, pathOf(`elements.${e.id ?? i}`), i));
      },
    };
  },
};

class Drawing {
  /** Rectangle and scene id of whatever a line can connect. */
  private readonly areas: ReadonlyMap<string, { rect: Rect; boxId: string }>;

  constructor(
    elements: readonly CanvasElement[],
    private readonly left: number,
    private readonly top: number,
    private readonly scale: number,
    private readonly ctx: LayoutContext,
  ) {
    const withId = elements.filter((e) => hasArea(e) && e.id !== undefined);
    this.areas = new Map(withId.map((e) => [e.id!, { rect: this.rectOf(e), boxId: ctx.pen.newId() }]));
  }

  add(e: CanvasElement, path: string, index: number): void {
    const { order = 0, step } = this.ctx.motion;
    const own = step ?? (e.step === undefined ? undefined : e.step - 1);
    const motion: Motion = own === undefined ? { order: order + Math.min(index, 10) } : { step: own };
    if (isLine(e)) this.addLine(e, path, motion);
    else if (e.kind === 'polygon') this.addPolygon(e, path, motion);
    else this.addArea(e, path, motion);
  }

  private point(x: number, y: number): Point {
    return [this.left + x * this.scale, this.top + y * this.scale];
  }
  private rectOf({ x = 0, y = 0, w = 0, h = 0 }: CanvasElement): Rect {
    const [left, top] = this.point(x, y);
    return { x: left, y: top, w: w * this.scale, h: h * this.scale };
  }
  private color(name: string | undefined): string | undefined {
    return name === undefined || name === 'none' ? undefined : colorOf(name, this.ctx);
  }

  private addArea(e: CanvasElement, path: string, motion: Motion): void {
    const { pen, theme, sizes } = this.ctx;
    const { x, y, w, h } = this.rectOf(e);
    const isText = e.kind === 'text';
    const fill = this.color(e.fill ?? (isText ? 'none' : 'box'));
    // Over a fill the drawing chose, the text takes whichever color is legible on it.
    const isBrandBox = fill === undefined || fill === theme.box;
    const ink = isBrandBox ? colorOf('text', this.ctx) : textOn(fill);
    const muted = isBrandBox ? colorOf('muted', this.ctx) : ink;
    const size = Math.max(MINIMUM_TEXT, sizes[e.size ?? 'body'] * this.scale);
    const center = (e.align ?? (e.kind === 'ellipse' ? 'center' : 'left')) === 'center';
    const paragraphs: Paragraph[] = [];
    if (e.title)
      paragraphs.push({ text: e.title, size, weight: 600, color: ink, lineHeight: 1.2, center, gap: 6 });
    if (e.text)
      paragraphs.push({
        text: e.text,
        size: e.title ? Math.max(MINIMUM_TEXT, size * 0.88) : size,
        color: e.title ? muted : ink,
        lineHeight: 1.35,
        center,
      });
    const pad = isText ? 0 : PADDING * this.scale;
    const stroke = this.color(e.stroke);
    pen.text(path, x, y, w, paragraphs, {
      ...motion,
      id: this.areas.get(e.id ?? '')?.boxId,
      h,
      fill,
      border: stroke,
      borderWidth: stroke ? (e.weight ?? 1.5) : undefined,
      valign: isText ? 'top' : 'middle',
      pad: [pad, pad, pad, pad],
      ...(e.kind === 'ellipse' ? { ellipse: true } : { radius: isText ? 0 : Math.min(sizes.corner, h / 2) }),
    });
  }

  private addPolygon(e: CanvasElement, path: string, motion: Motion): void {
    const points = (e.points ?? []).map(({ x, y }) => this.point(x, y));
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const stroke = this.color(e.stroke);
    this.ctx.pen.add({
      kind: 'path',
      target: this.ctx.pen.address(path),
      x,
      y,
      w: Math.max(1, Math.max(...xs) - x),
      h: Math.max(1, Math.max(...ys) - y),
      commands: polygon(points.map(([px, py]): Point => [px - x, py - y])),
      fill: this.color(e.fill ?? 'box'),
      stroke,
      strokeWidth: e.weight,
      ...motion,
    });
  }

  private addLine(e: CanvasElement, path: string, motion: Motion): void {
    const { pen, theme } = this.ctx;
    const [a, b] = [this.areas.get(e.from ?? ''), this.areas.get(e.to ?? '')];
    const color = this.color(e.stroke) ?? theme.neutral;
    const weight = e.weight ?? 2.5;
    const arrow = e.kind === 'arrow';
    if (a && b) {
      pen.add({
        kind: 'connection',
        from: a.boxId,
        to: b.boxId,
        sides: facingSides(a.rect, b.rect),
        color,
        weight,
        arrow,
        ...motion,
      });
      return;
    }
    const [[x1, y1], [x2, y2]] = [this.point(e.x ?? 0, e.y ?? 0), this.point(e.x2 ?? 0, e.y2 ?? 0)];
    const [x, y] = [Math.min(x1, x2), Math.min(y1, y2)];
    pen.add({
      kind: 'path',
      target: pen.address(path),
      x,
      y,
      w: Math.max(1, Math.abs(x2 - x1)),
      h: Math.max(1, Math.abs(y2 - y1)),
      commands: [
        ['M', x1 - x, y1 - y],
        ['L', x2 - x, y2 - y],
      ],
      stroke: color,
      strokeWidth: weight,
      arrow,
      ...motion,
    });
  }
}
