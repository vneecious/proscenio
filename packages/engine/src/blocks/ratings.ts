import { labelsFor } from '../text/locale.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';
import { drawRating, isScore, wordFor, type Rating } from './symbols.js';

interface RatingsProps {
  columns: string[];
  rows: { label: string; cells: { rating: Rating; text?: string }[] }[];
  highlight?: number;
}
const [HEADER, MINIMUM_ROW, MAXIMUM_ROW, MARK, GAP] = [44, 44, 72, 22, 10];
const LABEL_SHARE = 0.28;

/** Rows judged against columns. Every mark comes with a word, so nobody depends on its color. */
export const ratings: CalculationBlock = {
  about: 'A table of marks: yes or no, status, or a score from 0 to 4',
  reads: ['columns', 'rows', 'highlight'],
  measure({ props, pathOf }, ctx, width) {
    const { columns, rows, highlight } = props as unknown as RatingsProps;
    const { pen, problems, theme, sizes, motion, text } = ctx;
    const labels = labelsFor(ctx.language);
    rows.forEach(({ cells }, r) => {
      if (cells.length !== columns.length)
        problems.push({
          target: pen.address(pathOf(`rows.${r}.cells`)),
          message: `has ${cells.length} cells and the table has ${columns.length} columns`,
        });
    });
    if (highlight !== undefined && highlight > columns.length)
      problems.push({
        target: pen.address(pathOf('highlight')),
        message: `points at column ${highlight} and the table has ${columns.length}`,
      });
    const labelWidth = width * LABEL_SHARE;
    const w = (width - labelWidth) / columns.length;
    const textWidth = w - MARK - GAP - 28;
    const small = { size: sizes.small, lineHeight: 1.25 };
    const labelOf = (label: string): Paragraph => ({
      ...small,
      text: label,
      size: sizes.small + 1,
      weight: 600,
      color: theme.text,
    });
    const cellOf = (cell: { rating: Rating; text?: string }): Paragraph => ({
      ...small,
      text: cell.text ?? wordFor(cell.rating, labels),
      color: isScore(cell.rating) && !cell.text ? theme.muted : theme.text,
    });
    const needed = rows.map(({ label, cells }) =>
      Math.max(
        MINIMUM_ROW,
        text.height([labelOf(label)], labelWidth - 16) + 16,
        ...cells.map((cell) => text.height([cellOf(cell)], textWidth) + 16),
      ),
    );
    const height = HEADER + needed.reduce((a, b) => a + b, 0);
    const room = needed.map((h) => Math.max(0, MAXIMUM_ROW - h));
    const totalRoom = room.reduce((a, b) => a + b, 0);
    return {
      height,
      maxHeight: height + totalRoom,
      draw: (x, y, _, h) => {
        const share = totalRoom ? (h - height) / totalRoom : 0;
        const left = (c: number) => x + labelWidth + c * w;
        if (highlight && highlight <= columns.length)
          pen.text(undefined, left(highlight - 1), y, w, [], {
            ...motion,
            h,
            fill: theme.box,
            radius: Math.min(sizes.corner, 12),
          });
        columns.forEach((name, c) =>
          pen.text(
            pathOf(`columns.${c}`),
            left(c),
            y,
            w,
            [
              {
                ...small,
                text: name,
                weight: 600,
                color: highlight === c + 1 ? theme.accentText : theme.muted,
              },
            ],
            { h: HEADER, valign: 'middle', pad: [0, 10, 0, 14] },
          ),
        );
        let top = y + HEADER;
        rows.forEach(({ label, cells }, r) => {
          const own = { ...motion, order: (motion.order ?? 0) + r };
          const rowHeight = needed[r] + share * room[r];
          pen.line(x, top, x + width, top, { color: theme.border, weight: 1 });
          pen.text(pathOf(`rows.${r}.label`), x, top, labelWidth - 16, [labelOf(label)], {
            ...own,
            h: rowHeight,
            valign: 'middle',
          });
          cells.slice(0, columns.length).forEach((cell, c) => {
            drawRating(ctx, cell.rating, left(c) + 14, top + (rowHeight - MARK) / 2, MARK, own);
            pen.text(
              pathOf(`rows.${r}.cells.${c}`),
              left(c) + 14 + MARK + GAP,
              top,
              textWidth,
              [cellOf(cell)],
              {
                ...own,
                h: rowHeight,
                valign: 'middle',
              },
            );
          });
          top += rowHeight;
        });
      },
    };
  },
};
