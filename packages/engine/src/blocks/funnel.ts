import { mix } from '../brand/colors.js';
import { polygon } from '../layout/shapes.js';
import { decimalsFor, formatValue, labelsFor, type NumberStyle } from '../text/locale.js';
import type { CalculationBlock } from './block.js';

interface Stage {
  label: string;
  value?: number;
  text?: string;
}
interface FunnelProps {
  stages: Stage[];
  format?: NumberStyle;
  currency?: string;
}
const [MINIMUM_ROW, MAXIMUM_ROW, GAP] = [64, 100, 6];
const SHAPE = { share: 0.38, narrowest: 0.28, thinnest: 0.04 };
const [VALUE_WIDTH, RATE_WIDTH] = [150, 190];

/** Stages that get narrower. With values, the rate between them is computed. */
export const funnel: CalculationBlock = {
  about: 'Stages of a funnel, with the rate from each one to the next',
  reads: ['stages', 'format', 'currency'],
  measure({ props, pathOf, style }, ctx, width) {
    const { stages, format = 'number', currency = 'USD' } = props as unknown as FunnelProps;
    const { pen, problems, theme, sizes, motion, language } = ctx;
    const report = (path: string, message: string) =>
      problems.push({ target: pen.address(pathOf(path)), message });
    const values = stages.map(({ value }) => value);
    const known = values.filter((value) => value !== undefined);
    const hasValues = known.length === stages.length;
    if (known.length && !hasValues) report('stages', 'needs a value in every stage, or in none');
    if (known.some((value) => value < 0)) report('stages', 'cannot have negative values');
    if (hasValues)
      known.forEach((value, i) => {
        if (i && value > known[i - 1])
          report(
            `stages.${i}.value`,
            'is larger than the stage before it, so this is not a funnel. Use bars',
          );
      });
    const isProportional = style.width === 'proportional' && hasValues && known[0] > 0;
    const count = stages.length;
    const shareAt = (i: number): number => {
      if (isProportional) return Math.max(SHAPE.thinnest, known[Math.min(i, count - 1)] / known[0]);
      return 1 - (1 - SHAPE.narrowest) * (i / count);
    };
    const show = (value: number) =>
      formatValue(value, { style: format, currency, language, decimals: decimalsFor(known) });
    return {
      height: count * MINIMUM_ROW + (count - 1) * GAP,
      maxHeight: count * MAXIMUM_ROW + (count - 1) * GAP,
      draw: (x, y, _, h) => {
        const row = (h - (count - 1) * GAP) / count;
        const full = width * SHAPE.share;
        const left = x + full + 40;
        const textLeft = hasValues ? left + VALUE_WIDTH : left;
        const right = x + width - (hasValues ? RATE_WIDTH : 0);
        stages.forEach((stage, i) => {
          const top = y + i * (row + GAP);
          const [a, b] = [shareAt(i) * full, shareAt(i + 1) * full];
          const own = { ...motion, order: (motion.order ?? 0) + i };
          pen.add({
            kind: 'path',
            target: pen.address(pathOf(`stages.${i}`)),
            ...own,
            ...{ x, y: top, w: full, h: row },
            commands: polygon([
              [(full - a) / 2, 0],
              [(full + a) / 2, 0],
              [(full + b) / 2, row],
              [(full - b) / 2, row],
            ]),
            fill: mix(theme.accent, theme.background[1], (i / count) * 0.7),
          });
          if (stage.value !== undefined && hasValues)
            pen.text(
              pathOf(`stages.${i}.value`),
              left,
              top,
              VALUE_WIDTH - 16,
              [
                {
                  text: show(stage.value),
                  size: sizes.body + 8,
                  weight: 600,
                  font: 'heading',
                  color: theme.text,
                  lineHeight: 1.1,
                },
              ],
              { ...own, h: row, valign: 'middle' },
            );
          const label = {
            text: stage.label,
            size: sizes.body,
            weight: 600,
            color: theme.text,
            lineHeight: 1.2,
            gap: 2,
          };
          const text = { text: stage.text ?? '', size: sizes.small, color: theme.muted, lineHeight: 1.25 };
          pen.text(
            pathOf(`stages.${i}.label`),
            textLeft,
            top,
            right - textLeft - 20,
            stage.text ? [label, text] : [label],
            {
              ...own,
              h: row,
              valign: 'middle',
            },
          );
          if (!hasValues || !i || !known[i - 1]) return;
          const rate = Math.round((known[i] / known[i - 1]) * 1000) / 10;
          const share = {
            style: 'percent' as const,
            currency,
            language,
            decimals: rate < 10 ? decimalsFor([rate]) : 0,
          };
          pen.text(
            undefined,
            right,
            top,
            RATE_WIDTH,
            [
              {
                text: formatValue(rate, share),
                size: sizes.body,
                weight: 600,
                color: theme.accentText,
                lineHeight: 1.2,
              },
              {
                text: labelsFor(language).ofPrevious,
                size: sizes.small - 2,
                color: theme.muted,
                lineHeight: 1.2,
              },
            ],
            { ...own, h: row, valign: 'middle', pad: [0, 0, 0, 16] },
          );
          pen.line(right, top + 10, right, top + row - 10, { ...own, color: theme.border, weight: 2 });
        });
      },
    };
  },
};
