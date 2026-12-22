import type { Rect } from '../layout/scene.js';
import { sector } from '../layout/shapes.js';
import { decimalsFor, formatValue, labelsFor, type NumberStyle } from '../text/locale.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';

interface Goal {
  label: string;
  actual: number;
  target: number;
  note?: string;
}
interface ProgressProps {
  goals: Goal[];
  format?: NumberStyle;
  currency?: string;
}
const BAR = { row: 80, maximum: 116, thickness: 14 };
const RING = { row: 220, maximum: 340, columns: 3, thickness: 0.15, text: 96 };

/** How much of each goal was reached. The share is always computed, never typed. */
export const progress: CalculationBlock = {
  about: 'Goals as bars or rings, with the share reached computed from the numbers',
  reads: ['goals', 'format', 'currency'],
  measure({ props, pathOf, style }, ctx, width) {
    const { goals, format = 'number', currency = 'USD' } = props as unknown as ProgressProps;
    const { pen, problems, theme, sizes, motion, language } = ctx;
    goals.forEach(({ target, actual }, i) => {
      const message =
        target <= 0 ? 'needs a target above zero' : actual < 0 ? 'cannot be negative' : undefined;
      if (message) problems.push({ target: pen.address(pathOf(`goals.${i}`)), message });
    });
    const decimals = decimalsFor(goals.flatMap(({ actual, target }) => [actual, target]));
    const show = (value: number) => formatValue(value, { style: format, currency, language, decimals });
    const shareOf = ({ actual, target }: Goal) => (target > 0 ? actual / target : 0);
    const percent = (goal: Goal) => `${Math.round(shareOf(goal) * 100)}%`;
    const detail = (goal: Goal): Paragraph => ({
      text: [`${show(goal.actual)} ${labelsFor(language).of} ${show(goal.target)}`, goal.note]
        .filter(Boolean)
        .join(' · '),
      size: sizes.small,
      color: theme.muted,
      lineHeight: 1.3,
    });
    const orderOf = (i: number) => ({ ...motion, order: (motion.order ?? 0) + i });

    if (style.shape === 'ring') {
      const columns = Math.min(RING.columns, goals.length);
      const rows = Math.ceil(goals.length / columns);
      return {
        height: rows * RING.row,
        maxHeight: rows * RING.maximum,
        draw: (x, y, _, h) => {
          const cell = { w: width / columns, h: h / rows };
          goals.forEach((goal, i) => {
            const area = { x: x + (i % columns) * cell.w, y: y + Math.floor(i / columns) * cell.h, ...cell };
            drawRing(goal, area, i);
          });
        },
      };
    }
    return {
      height: goals.length * BAR.row,
      maxHeight: goals.length * BAR.maximum,
      draw: (x, y, w, h) =>
        goals.forEach((goal, i) =>
          drawBar(goal, { x, y: y + (i * h) / goals.length, w, h: h / goals.length }, i),
        ),
    };

    function drawBar(goal: Goal, { x, y, w, h }: Rect, i: number): void {
      const top = y + (h - BAR.row) / 2;
      const label = { text: goal.label, size: sizes.body, weight: 600, color: theme.text, lineHeight: 1.2 };
      const own = orderOf(i);
      pen.text(pathOf(`goals.${i}.label`), x, top, w - 120, [label], { ...own, h: 28 });
      const share = { ...label, text: percent(goal), color: theme.accentText };
      const shareWidth = Math.ceil(ctx.text.width(share.text, share.size, share.weight) / 0.95);
      pen.text(pathOf(`goals.${i}.actual`), x + w - shareWidth, top, shareWidth, [share], { ...own, h: 28 });
      const bar = { ...own, h: BAR.thickness, radius: BAR.thickness / 2 };
      pen.text(undefined, x, top + 32, w, [], { ...bar, fill: theme.border });
      const filled = Math.min(1, shareOf(goal)) * w;
      if (filled > 0)
        pen.text(undefined, x, top + 32, Math.max(BAR.thickness, filled), [], {
          ...bar,
          fill: theme.accent,
          wipe: true,
        });
      pen.text(pathOf(`goals.${i}`), x, top + 51, w, [detail(goal)], { ...own, h: 26 });
    }

    function drawRing(goal: Goal, { x, y, w, h }: Rect, i: number): void {
      const size = Math.min(w - 40, h - RING.text);
      const [left, r] = [x + (w - size) / 2, size / 2];
      const inner = r * (1 - 2 * RING.thickness);
      const own = orderOf(i);
      const area = { x: left, y, w: size, h: size };
      const share = Math.min(1, shareOf(goal));
      pen.add({ kind: 'path', ...own, ...area, commands: sector(r, r, inner, r, 0, 1), fill: theme.border });
      if (share > 0)
        pen.add({
          kind: 'path',
          ...own,
          ...area,
          commands: sector(r, r, inner, r, 0, share),
          fill: theme.accent,
        });
      const number = {
        text: percent(goal),
        size: Math.round(size * 0.2),
        weight: 600,
        color: theme.text,
        center: true,
        lineHeight: 1.1,
      };
      pen.text(pathOf(`goals.${i}.actual`), left, y, size, [number], { ...own, h: size, valign: 'middle' });
      const label = {
        text: goal.label,
        size: sizes.body,
        weight: 600,
        color: theme.text,
        center: true,
        lineHeight: 1.2,
        gap: 4,
      };
      pen.text(
        pathOf(`goals.${i}`),
        x + 10,
        y + size + 12,
        w - 20,
        [label, { ...detail(goal), center: true }],
        { ...own, h: RING.text - 12 },
      );
    }
  },
};
