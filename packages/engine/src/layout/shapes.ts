/**
 * Geometry for free shapes. Calculation blocks use it to draw what boxes and lines cannot, such as an arc, a funnel or
 * an icon. HTML draws the commands as an SVG path and PowerPoint as an editable custom shape.
 */

/** Move, line, cubic curve and close. Coordinates are pixels from the top left corner of the element. */
export type PathCommand =
  | readonly ['M' | 'L', x: number, y: number]
  | readonly ['C', x1: number, y1: number, x2: number, y2: number, x: number, y: number]
  | readonly ['Z'];

export type Point = readonly [x: number, y: number];

/** A closed shape with straight sides. */
export const polygon = (points: readonly Point[]): PathCommand[] => [
  ...points.map(([x, y], i): PathCommand => [i ? 'L' : 'M', x, y]),
  ['Z'],
];

const QUARTER = Math.PI / 2;
/** A point on a circle. Turns go clockwise from the top: 0.25 is three o'clock. */
export const onCircle = (cx: number, cy: number, r: number, turn: number): Point => [
  cx + r * Math.sin(turn * 4 * QUARTER),
  cy - r * Math.cos(turn * 4 * QUARTER),
];

/** An arc as cubic curves of at most a quarter of a circle each, which is as precise as a screen can show. */
export function arc(cx: number, cy: number, r: number, from: number, to: number): PathCommand[] {
  const pieces = Math.max(1, Math.ceil(Math.abs(to - from) * 4 - 1e-9));
  const step = (to - from) / pieces;
  const handle = (4 / 3) * Math.tan((step * 4 * QUARTER) / 4) * r;
  return Array.from({ length: pieces }, (_, i): PathCommand => {
    const [a, b] = [(from + step * i) * 4 * QUARTER, (from + step * (i + 1)) * 4 * QUARTER];
    const [x0, y0] = onCircle(cx, cy, r, from + step * i);
    const [x3, y3] = onCircle(cx, cy, r, from + step * (i + 1));
    return [
      'C',
      x0 + handle * Math.cos(a),
      y0 + handle * Math.sin(a),
      x3 - handle * Math.cos(b),
      y3 - handle * Math.sin(b),
      x3,
      y3,
    ];
  });
}

/** A slice of a ring, between two turns. With an inner radius of zero, it is a slice of a pie. */
export function sector(
  cx: number,
  cy: number,
  inner: number,
  outer: number,
  from: number,
  to: number,
): PathCommand[] {
  const [startX, startY] = onCircle(cx, cy, outer, from);
  const [backX, backY] = onCircle(cx, cy, inner, to);
  return [
    ['M', startX, startY],
    ...arc(cx, cy, outer, from, to),
    ['L', backX, backY],
    ...(inner > 0 ? arc(cx, cy, inner, to, from) : []),
    ['Z'],
  ];
}
