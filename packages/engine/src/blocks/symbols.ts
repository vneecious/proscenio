/** Small drawings shared by several blocks: icons, status marks and QR codes. All of them are paths. */
import qrcode from 'qrcode-generator';
import { legibleOn } from '../brand/colors.js';
import type { LayoutContext } from '../layout/context.js';
import type { Motion, Rect } from '../layout/scene.js';
import { arc, onCircle, polygon, sector, type PathCommand } from '../layout/shapes.js';
import type { Labels } from '../text/locale.js';

/** Draws an icon of the brand or of the built-in set, scaled to a square. */
export function drawIcon(
  ctx: LayoutContext,
  name: string,
  { x, y, w }: Pick<Rect, 'x' | 'y' | 'w'>,
  color: string,
  motion: Motion = {},
): void {
  const { size, shapes } = ctx.registry.icons[name];
  const scale = w / size;
  for (const { path, stroke, evenOdd } of shapes)
    ctx.pen.add({
      kind: 'path',
      ...motion,
      ...{ x, y, w, h: w },
      commands: toCommands(path, scale),
      ...(stroke === undefined ? { fill: color, evenOdd } : { stroke: color, strokeWidth: stroke * scale }),
    });
}

const toCommands = (path: string, scale: number): PathCommand[] =>
  [...path.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(
    ([, command, numbers]) =>
      [
        command,
        ...(numbers.match(/-?[\d.]+/g) ?? []).map((n) => Number(n) * scale),
      ] as unknown as PathCommand,
  );

/** Ratings are the same in every company, and so are their colors. Each one also has its own drawing and word. */
export const RATINGS = [
  'yes',
  'partial',
  'no',
  'good',
  'attention',
  'problem',
  '0',
  '1',
  '2',
  '3',
  '4',
] as const;
export type Rating = (typeof RATINGS)[number];
const TOP_SCORE = 4;
const [GREEN, AMBER, RED] = ['#1f8a4c', '#c27803', '#c4322b'];
/** Enough contrast for a drawing. Text asks for more. */
const SHAPE_CONTRAST = 3;

export const isScore = (rating: Rating): boolean => /^\d$/.test(rating);
export const wordFor = (rating: Rating, labels: Labels): string =>
  isScore(rating) ? `${rating}/${TOP_SCORE}` : labels[rating as 'yes'];

/** Marks inside a unit square, drawn over a filled shape. */
const TICK = [
  ['M', 0.29, 0.52],
  ['L', 0.44, 0.67],
  ['L', 0.72, 0.36],
] as const;
const CROSS = [
  ['M', 0.35, 0.35],
  ['L', 0.65, 0.65],
  ['M', 0.65, 0.35],
  ['L', 0.35, 0.65],
] as const;
const DASH = [
  ['M', 0.3, 0.5],
  ['L', 0.7, 0.5],
] as const;
const BANG = [
  ['M', 0.5, 0.4],
  ['L', 0.5, 0.63],
  ['M', 0.5, 0.79],
  ['L', 0.5, 0.8],
] as const;

export function drawRating(
  ctx: LayoutContext,
  rating: Rating,
  x: number,
  y: number,
  size: number,
  motion: Motion = {},
): void {
  const { theme, pen } = ctx;
  const page = theme.background[1];
  const area = { x, y, w: size, h: size, ...motion };
  const r = size / 2;
  // A sector would draw a line to its center when it is only an outline.
  const disc: PathCommand[] = [['M', ...onCircle(r, r, r, 0)], ...arc(r, r, r, 0, 1), ['Z']];
  if (isScore(rating)) {
    const share = Number(rating) / TOP_SCORE;
    if (share < 1) pen.add({ kind: 'path', ...area, commands: disc, fill: theme.border });
    if (share > 0)
      pen.add({ kind: 'path', ...area, commands: sector(r, r, 0, r, 0, share), fill: theme.accent });
    return;
  }
  const tone = {
    yes: theme.accent,
    partial: theme.neutral,
    no: theme.neutral,
    good: GREEN,
    attention: AMBER,
    problem: RED,
  }[rating as 'yes'];
  const fill = legibleOn(tone, page, SHAPE_CONTRAST);
  const isHollow = rating === 'no';
  const outline =
    rating === 'attention'
      ? polygon([
          [r, 0],
          [size, size * 0.94],
          [0, size * 0.94],
        ])
      : rating === 'problem'
        ? polygon([
            [size * 0.3, 0],
            [size * 0.7, 0],
            [size, size * 0.3],
            [size, size * 0.7],
            [size * 0.7, size],
            [size * 0.3, size],
            [0, size * 0.7],
            [0, size * 0.3],
          ])
        : disc;
  pen.add({
    kind: 'path',
    ...area,
    commands: outline,
    ...(isHollow ? { stroke: fill, strokeWidth: size * 0.09 } : { fill }),
  });
  const mark = { yes: TICK, good: TICK, no: CROSS, problem: CROSS, partial: DASH, attention: BANG }[
    rating as 'yes'
  ];
  pen.add({
    kind: 'path',
    ...area,
    commands: mark.map(([command, px, py]): PathCommand => [command, px * size, py * size]),
    stroke: isHollow ? fill : page,
    strokeWidth: size * 0.1,
  });
}

/** A QR code as a single editable shape. Dark modules in a row are joined, to keep the shape small. */
export function qrPath(text: string, size: number): PathCommand[] {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const unit = size / count;
  const commands: PathCommand[] = [];
  for (let row = 0; row < count; row++) {
    for (let from = 0; from < count; from++) {
      if (!code.isDark(row, from)) continue;
      let to = from;
      while (to < count && code.isDark(row, to)) to++;
      const [left, right, top, bottom] = [from * unit, to * unit, row * unit, (row + 1) * unit];
      commands.push(
        ...polygon([
          [left, top],
          [right, top],
          [right, bottom],
          [left, bottom],
        ]),
      );
      from = to;
    }
  }
  return commands;
}
