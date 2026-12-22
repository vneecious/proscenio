/** Boxes: the shared look of steps, cards, layers and tree nodes. */
import type { BoxStyle } from '../cards/card.js';
import { evaluate, test, type Scope } from '../cards/expression.js';
import type { Paragraph } from '../text/measure.js';
import { colorOf, type LayoutContext, type OptionValues, type Surface } from './context.js';
import type { Insets, Motion, Rect } from './scene.js';

export type BoxShape = 'filled' | 'outline' | 'bar' | 'open';

export interface ResolvedBox {
  shape: BoxShape;
  radius: number;
  highlight: boolean;
  chevron: boolean;
  fill?: string;
  opacity?: number;
  minHeight: number;
  /** What text inside the box sits on. */
  surface: Surface;
}

const CORNERS: Record<string, number> = { square: 0, soft: 8, round: 22 };

export const cornerRadius = (corners: unknown, ctx: LayoutContext, max = Infinity): number =>
  Math.min(CORNERS[String(corners)] ?? ctx.sizes.corner, max);

const surfaceFor = (shape: BoxShape, highlight: boolean, outside: Surface): Surface => {
  if (!highlight) return outside;
  return shape === 'filled' ? 'accent' : 'emphasis';
};

/** Box from the two options every box component has, used by the calculation blocks. */
export function boxFromOptions(
  style: OptionValues,
  highlight: boolean,
  ctx: LayoutContext,
  maxRadius?: number,
): ResolvedBox {
  const shape = style.shape as BoxShape;
  return {
    shape,
    highlight,
    chevron: false,
    radius: cornerRadius(style.corners, ctx, maxRadius),
    minHeight: 0,
    surface: surfaceFor(shape, highlight, ctx.surface),
  };
}

export function resolveBox(box: BoxStyle, scope: Scope, ctx: LayoutContext): ResolvedBox {
  const shape = (evaluate(box.shape, scope) as BoxShape | undefined) ?? 'filled';
  const highlight = test(box.highlight, scope);
  const chevron = test(box.chevron, scope);
  const fill = evaluate(box.fill, scope);
  return {
    shape,
    highlight,
    chevron,
    radius: chevron ? 0 : cornerRadius(evaluate(box.corners, scope), ctx, box.radius),
    fill: typeof fill === 'string' ? colorOf(fill, ctx) : undefined,
    opacity: box.opacity === undefined ? undefined : Number(evaluate(box.opacity, scope)),
    minHeight: box.minHeight ?? 0,
    surface: surfaceFor(shape, highlight, ctx.surface),
  };
}

interface Drawing {
  path?: string;
  paragraphs?: Paragraph[];
  pad?: Insets;
  valign?: 'top' | 'middle' | 'bottom';
  motion: Motion;
  id?: string;
}

/** Draws a box and the text inside it, so that in PowerPoint they are a single shape. */
export function drawBox(box: ResolvedBox, { x, y, w, h }: Rect, drawing: Drawing, ctx: LayoutContext): void {
  const { theme, pen } = ctx;
  const { shape, highlight } = box;
  const { motion, path, paragraphs = [], pad, valign, id } = drawing;
  const strong = highlight ? theme.accent : theme.neutral;
  const looks = {
    filled: highlight
      ? { fill: theme.accent }
      : { fill: box.fill ?? theme.box, ...(box.fill ? {} : { border: theme.border }) },
    outline: { border: strong, borderWidth: highlight ? 2.5 : 1.5 },
    bar: { fill: box.fill ?? theme.box },
    open: {},
  }[shape];
  const rounded = shape === 'filled' || shape === 'outline';
  pen.text(path, x, y, w, paragraphs, {
    ...motion,
    ...looks,
    fillOpacity: box.opacity,
    id,
    h,
    pad,
    valign,
    chevron: box.chevron,
    radius: rounded ? box.radius : 0,
  });
  if (shape === 'bar') pen.text(undefined, x, y, 5, [], { ...motion, h, fill: strong });
  if (shape === 'open') pen.line(x, y, x + w, y, { ...motion, color: strong, weight: highlight ? 4 : 2 });
}
