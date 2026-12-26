import { fixedBlock } from '../layout/context.js';
import type { TableElement } from '../layout/scene.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';

/** Padding of a cell, both sides added, and how much smaller its text is, by density. */
const DENSITIES = {
  dense: { row: 6, cell: 14, smaller: 2 },
  compact: { row: 8, cell: 28, smaller: 0 },
  normal: { row: 16, cell: 28, smaller: 0 },
  relaxed: { row: 30, cell: 28, smaller: 0 },
};
/** The smallest text a slide may have. */
const MIN_SIZE = 12;

interface TableProps {
  columns: string[];
  rows: string[][];
  widths?: number[];
  highlight?: number;
}

export const table: CalculationBlock = {
  about: 'A table. Rows grow with their text',
  reads: ['columns', 'rows', 'widths', 'highlight'],
  measure({ props, pathOf, style }, ctx, width) {
    const { columns, rows, widths = columns.map(() => 1), highlight } = props as unknown as TableProps;
    const { theme, sizes, text, pen, problems, motion } = ctx;
    const report = (path: string, message: string) =>
      problems.push({ target: pen.address(pathOf(path)), message });
    if (widths.length !== columns.length)
      report('widths', `has ${widths.length} values and the table has ${columns.length} columns`);
    if (highlight !== undefined && highlight > rows.length)
      report('highlight', `points at row ${highlight} and the table has ${rows.length}`);

    const density = DENSITIES[style.density as keyof typeof DENSITIES];
    const size = Math.max(sizes.small - density.smaller, Math.min(sizes.small, MIN_SIZE));
    const total = widths.reduce((a, b) => a + b, 0);
    const columnWidths = columns.map((_, i) => (width * (widths[i] ?? 1)) / total);
    const cell = (value: string, color: string, weight: number): Paragraph => ({
      text: value,
      size,
      lineHeight: 1.3,
      color,
      weight,
    });
    const headerColor =
      { dark: theme.onTableHeader, accent: theme.onAccent }[String(style.header)] ?? theme.text;
    const cells = [columns.map((name) => cell(name, headerColor, 600))];
    rows.forEach((row, r) => {
      if (row.length === 1) return void cells.push([cell(row[0], theme.accentText, 600)]);
      if (row.length !== columns.length)
        report(`rows.${r}`, `has ${row.length} cells and the table has ${columns.length} columns`);
      const on = highlight === r + 1;
      cells.push(
        row.map((value, c) =>
          cell(
            value,
            on ? theme.onAccent : c ? theme.muted : theme.text,
            c || style.firstColumn === 'normal' ? 400 : 600,
          ),
        ),
      );
    });

    const widthOf = (row: Paragraph[], c: number) =>
      (row.length === 1 ? width : (columnWidths[c] ?? 100)) - density.cell;
    const rowHeights = cells.map((row) =>
      Math.ceil(Math.max(...row.map((p, c) => text.height([p], widthOf(row, c)))) + density.row),
    );
    for (const row of cells) {
      row.forEach((p, c) => {
        const word = text.wordTooWide(p, widthOf(row, c));
        if (word) report('', `has the word "${word}", which does not fit its column`);
      });
    }
    const colors: TableElement['colors'] = {
      headerFill: { dark: theme.tableHeader, accent: theme.accent }[String(style.header)],
      headerRule: style.header === 'line' ? theme.accent : undefined,
      group: theme.group,
      border: theme.border,
      accent: theme.accent,
    };
    const height = rowHeights.reduce((a, b) => a + b, 0);
    const target = pen.address(pathOf('rows').replace(/\.?rows$/, ''));
    return fixedBlock(
      height,
      (x, y) =>
        void pen.add({
          kind: 'table',
          target,
          x,
          y,
          w: width,
          h: height,
          columnWidths,
          rowHeights,
          cellPadding: density.cell / 2,
          rows: cells,
          highlight,
          rules: style.rules as TableElement['rules'],
          colors,
          ...motion,
        }),
    );
  },
};
