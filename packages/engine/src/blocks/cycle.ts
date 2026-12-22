import { mix, textOn } from '../brand/colors.js';
import { boxFromOptions, drawBox } from '../layout/box.js';
import { colorOf } from '../layout/context.js';
import type { Insets } from '../layout/scene.js';
import { arc, onCircle, type PathCommand, type Point } from '../layout/shapes.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';

interface CycleProps {
  steps: { title: string; text?: string; highlight?: boolean }[];
  center?: string;
}
const RADIUS = { minimum: 140, maximum: 205 };
const NODE = 60;
/** The line between two points, and the open arrow at its end. */
const TRACK = { weight: 4, clearance: 14, arrow: 11 };
const PAD: Insets = [14, 20, 14, 20];
/** From the edge of the circle to the boxes, and between boxes of the same side. */
const [REACH, SPACING] = [74, 16];
const LEADER_CLEARANCE = 8;

/** Steps that start again: numbered points on a circle, with a box for each one on the sides. */
export const cycle: CalculationBlock = {
  about: 'Steps that start again, as numbered points on a circle with their boxes on the sides',
  reads: ['steps', 'center'],
  measure({ props, pathOf, style }, ctx, width) {
    const { steps, center } = props as unknown as CycleProps;
    const { pen, sizes, text, theme, motion } = ctx;
    const count = steps.length;
    const page = theme.background[1];
    const hasHighlight = steps.some(({ highlight }) => highlight);
    const turnOf = (i: number) => (i + 0.5) / count;
    const isRight = (i: number) => turnOf(i) <= 0.5;
    /** Height of a point, from -1 at the top of the circle to 1 at the bottom. */
    const levels = steps.map((_, i) => onCircle(0, 0, 1, turnOf(i))[1]);

    const room = width / 2 - RADIUS.maximum - REACH;
    const boxes = steps.map((step) => {
      const box = boxFromOptions(style, step.highlight === true, ctx);
      const inside = { ...ctx, surface: box.surface };
      const title = {
        text: step.title,
        size: sizes.body + 2,
        weight: 600,
        color: colorOf('text', inside),
        lineHeight: 1.2,
        gap: 4,
      };
      const body = {
        text: step.text ?? '',
        size: sizes.small,
        color: colorOf('muted', inside),
        lineHeight: 1.35,
      };
      const paragraphs: Paragraph[] = step.text ? [title, body] : [title];
      return { box, paragraphs, height: text.height(paragraphs, room - PAD[1] - PAD[3]) + PAD[0] + PAD[2] };
    });
    const boxHeight = Math.ceil(Math.max(...boxes.map(({ height }) => height)));

    // The circle grows until the boxes of each side fit one under the other.
    let least = RADIUS.minimum;
    for (let i = 0; i < count; i++)
      for (let j = i + 1; j < count; j++)
        if (isRight(i) === isRight(j))
          least = Math.max(least, (boxHeight + SPACING) / Math.abs(levels[i] - levels[j]));
    const steepest = Math.max(...levels.map(Math.abs));
    const heightFor = (r: number) => Math.ceil(2 * Math.max(r + NODE / 2, steepest * r + boxHeight / 2));
    const height = heightFor(least);

    return {
      height,
      maxHeight: Math.max(height, heightFor(RADIUS.maximum)),
      draw: (x, y, _, h) => {
        const r = Math.min((h - NODE) / 2, (h - boxHeight) / 2 / steepest);
        const [cx, cy] = [x + width / 2, y + h / 2];
        const square = { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r };
        const tone = (i: number) => {
          if (hasHighlight) return steps[i].highlight ? theme.accent : mix(theme.accent, page, 0.7);
          return mix(theme.accent, page, (i / count) * 0.5);
        };
        const turnsOf = (pixels: number) => pixels / (2 * Math.PI * r);

        steps.forEach((_step, i) => {
          const own = { ...motion, order: (motion.order ?? 0) + i };
          const [px, py] = onCircle(cx, cy, r, turnOf(i));
          drawTrack(i, own);
          const number = {
            text: String(i + 1),
            size: 24,
            weight: 600,
            font: 'heading' as const,
            color: textOn(tone(i)),
            center: true,
            lineHeight: 1,
          };
          pen.text(undefined, px - NODE / 2, py - NODE / 2, NODE, [number], {
            ...own,
            h: NODE,
            valign: 'middle',
            radius: NODE / 2,
            fill: tone(i),
          });
          const side = isRight(i) ? 1 : -1;
          const edge = cx + side * (r + REACH);
          const from = px + side * (NODE / 2 + LEADER_CLEARANCE);
          pen.line(Math.min(from, edge), py, Math.max(from, edge), py, {
            ...own,
            color: theme.border,
            weight: 1.5,
          });
          const w = Math.min(room, 320);
          const rect = { x: isRight(i) ? edge : edge - w, y: py - boxHeight / 2, w, h: boxHeight };
          const { box, paragraphs } = boxes[i];
          drawBox(
            box,
            rect,
            { path: pathOf(`steps.${i}`), paragraphs, pad: PAD, valign: 'middle', motion: own },
            ctx,
          );
        });

        if (center) {
          const w = 1.3 * r;
          const paragraph = {
            text: center,
            size: sizes.body + 8,
            weight: 600,
            font: 'heading' as const,
            color: theme.text,
            center: true,
            lineHeight: 1.2,
          };
          pen.text(pathOf('center'), cx - w / 2, cy - r / 2, w, [paragraph], { h: r, valign: 'middle' });
        }

        /** From a point to the next one, ending in an open arrow. */
        function drawTrack(i: number, own: typeof motion): void {
          const away = turnsOf(NODE / 2 + TRACK.clearance);
          const [from, to] = [turnOf(i) + away, turnOf(i) + 1 / count - away];
          const [tipX, tipY] = onCircle(r, r, r, to);
          // The arrow follows the curve, so it points at where the line was a moment before its end.
          const angle = (to - turnsOf(TRACK.arrow) / 2) * 2 * Math.PI;
          const wing = (turn: number): Point => [
            tipX + TRACK.arrow * Math.cos(angle + turn),
            tipY + TRACK.arrow * Math.sin(angle + turn),
          ];
          const commands: PathCommand[] = [
            ['M', ...onCircle(r, r, r, from)],
            ...arc(r, r, r, from, to),
            ['M', ...wing(2.4)],
            ['L', tipX, tipY],
            ['L', ...wing(-2.4)],
          ];
          pen.add({ kind: 'path', ...own, ...square, commands, stroke: tone(i), strokeWidth: TRACK.weight });
        }
      },
    };
  },
};
