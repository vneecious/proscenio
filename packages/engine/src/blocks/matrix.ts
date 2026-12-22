import { boxFromOptions, drawBox } from '../layout/box.js';
import { colorOf, type LayoutContext } from '../layout/context.js';
import type { Insets, Rect } from '../layout/scene.js';
import { sector } from '../layout/shapes.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';

interface Axis {
  low: string;
  high: string;
}
interface MatrixProps {
  quadrants: { title: string; bullets?: string[]; highlight?: boolean }[];
  xAxis?: Axis;
  yAxis?: Axis;
  points?: { label: string; x: number; y: number }[];
}
const PAD: Insets = [18, 20, 18, 20];
const GAP = 14;
const AXIS = { bottom: 30, side: 120 };
const MINIMUM_WITH_POINTS = 190;
const MAXIMUM_ROW = 250;
const DOT = 14;

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Four quadrants, with lists inside or points placed on two axes. */
export const matrix: CalculationBlock = {
  about: 'Four quadrants on two axes, with lists or with points',
  reads: ['quadrants', 'xAxis', 'yAxis', 'points'],
  measure({ props, pathOf, style }, ctx, width) {
    const { quadrants, xAxis, yAxis, points = [] } = props as unknown as MatrixProps;
    const { pen, problems, sizes, text, theme, motion } = ctx;
    const report = (path: string, message: string) =>
      problems.push({ target: pen.address(pathOf(path)), message });
    if (points.length && !(xAxis && yAxis))
      report('points', 'need xAxis and yAxis, to say what their position means');
    if (points.length && quadrants.some(({ bullets }) => bullets?.length))
      report('points', 'and bullets do not go together. Keep one of them');
    const side = yAxis ? AXIS.side : 0;
    const bottom = xAxis ? AXIS.bottom : 0;
    const w = (width - side - GAP) / 2;
    const boxes = quadrants.map((quadrant) => {
      const box = boxFromOptions(style, quadrant.highlight === true, ctx);
      const inside = { ...ctx, surface: box.surface };
      const paragraphs: Paragraph[] = [
        {
          text: quadrant.title,
          size: points.length ? sizes.small : sizes.body + 2,
          weight: 600,
          color: colorOf('text', inside),
          lineHeight: 1.2,
          gap: 10,
        },
        ...(quadrant.bullets ?? []).map((bullet) => ({
          text: bullet,
          size: sizes.body - 1,
          color: colorOf('muted', inside),
          bullet: true,
          lineHeight: 1.3,
          gap: 6,
        })),
      ];
      return { box, paragraphs, height: text.height(paragraphs, w - PAD[1] - PAD[3]) + PAD[0] + PAD[2] };
    });
    const row = Math.ceil(
      Math.max(points.length ? MINIMUM_WITH_POINTS : 90, ...boxes.map(({ height }) => height)),
    );
    const height = 2 * row + GAP + bottom;
    return {
      height,
      maxHeight: Math.max(height, 2 * MAXIMUM_ROW + GAP + bottom),
      draw: (x, y, _, h) => {
        const area = { x: x + side, y, w: width - side, h: h - bottom };
        const rowHeight = (area.h - GAP) / 2;
        boxes.forEach(({ box, paragraphs }, i) => {
          const rect = {
            x: area.x + (i % 2) * (w + GAP),
            y: area.y + Math.floor(i / 2) * (rowHeight + GAP),
            w,
            h: rowHeight,
          };
          drawBox(
            box,
            rect,
            {
              path: pathOf(`quadrants.${i}`),
              paragraphs,
              pad: PAD,
              motion: { ...motion, order: (motion.order ?? 0) + i },
            },
            ctx,
          );
        });
        const word = (value: string) => ({
          text: value,
          size: sizes.small,
          weight: 600,
          color: theme.muted,
          lineHeight: 1.2,
        });
        if (yAxis) {
          pen.text(pathOf('yAxis.high'), x, area.y, side - 16, [word(yAxis.high)], {
            h: rowHeight,
            valign: 'top',
            pad: [18, 0, 0, 0],
          });
          pen.text(pathOf('yAxis.low'), x, area.y + rowHeight + GAP, side - 16, [word(yAxis.low)], {
            h: rowHeight,
            valign: 'bottom',
            pad: [0, 0, 18, 0],
          });
        }
        if (xAxis) {
          const top = area.y + area.h + 6;
          pen.text(pathOf('xAxis.low'), area.x, top, w, [word(xAxis.low)], {
            h: AXIS.bottom - 6,
            valign: 'middle',
          });
          const high = Math.ceil(text.width(xAxis.high, sizes.small, 600) / 0.95) + 4;
          pen.text(pathOf('xAxis.high'), area.x + area.w - high, top, high, [word(xAxis.high)], {
            h: AXIS.bottom - 6,
            valign: 'middle',
          });
        }
        const titles = boxes.map(({ paragraphs }, i) => ({
          x: area.x + (i % 2) * (w + GAP) + PAD[3],
          y: area.y + Math.floor(i / 2) * (rowHeight + GAP) + PAD[0],
          w: text.width(paragraphs[0].text, paragraphs[0].size, 600) + 8,
          h: 24,
        }));
        drawPoints(points, area, titles, pathOf, ctx);
      },
    };
  },
};

/** Dots with a label on the first free side: right, left, above or below. */
function drawPoints(
  points: NonNullable<MatrixProps['points']>,
  area: Rect,
  titles: Rect[],
  pathOf: (path: string) => string,
  ctx: LayoutContext,
): void {
  const { pen, sizes, text, theme, motion } = ctx;
  const inset = DOT;
  const dots = points.map(({ x, y }) => ({
    x: area.x + inset + x * (area.w - 2 * inset) - DOT / 2,
    y: area.y + inset + (1 - y) * (area.h - 2 * inset) - DOT / 2,
    w: DOT,
    h: DOT,
  }));
  const taken = [...titles, ...dots];
  points.forEach(({ label }, i) => {
    const dot = dots[i];
    const own = { ...motion, order: (motion.order ?? 0) + 4 + i };
    const w = Math.ceil(text.width(label, sizes.small, 600) / 0.95) + 6;
    const h = Math.ceil(sizes.small * 1.3);
    const middle = dot.y + (DOT - h) / 2;
    const center = dot.x + (DOT - w) / 2;
    const places = [
      { x: dot.x + DOT + 6, y: middle },
      { x: dot.x - w - 6, y: middle },
      { x: center, y: dot.y - h - 3 },
      { x: center, y: dot.y + DOT + 3 },
    ].map((place) => ({ ...place, w, h }));
    const isInside = (r: Rect) =>
      r.x >= area.x + 4 && r.x + r.w <= area.x + area.w - 4 && r.y >= area.y && r.y + r.h <= area.y + area.h;
    const place = places.find(
      (r) => isInside(r) && !taken.some((other) => other !== dot && overlaps(r, other)),
    );
    if (!place)
      pen.report(
        pathOf(`points.${i}`),
        'has no room for its label. Move it away from the others or shorten the label',
      );
    taken.push(place ?? places[0]);
    pen.add({
      kind: 'path',
      ...own,
      ...dot,
      commands: sector(DOT / 2, DOT / 2, 0, DOT / 2, 0, 1),
      fill: theme.accent,
    });
    const words = { text: label, size: sizes.small, weight: 600, color: theme.text, lineHeight: 1.3 };
    pen.text(pathOf(`points.${i}`), (place ?? places[0]).x, (place ?? places[0]).y, w, [words], {
      ...own,
      h,
    });
  });
}
