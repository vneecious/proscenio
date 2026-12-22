import { mix, seriesColors } from '../brand/colors.js';
import { UNBOUNDED, type LayoutContext } from '../layout/context.js';
import type { ChartData, ChartSeries, ChartStack, ChartType } from '../layout/scene.js';
import { decimalsFor, type NumberFormat, type NumberStyle } from '../text/locale.js';
import type { CalculationBlock } from './block.js';

const MAX_SLICES = 8;
const MIN_AREA_LABELS = 3;
const isRound = (type: ChartType) => type === 'pie' || type === 'donut';

interface Detail {
  label: string;
  type?: ChartType;
  labels: string[];
  values: number[];
}
interface ChartProps {
  title?: string;
  type?: ChartType;
  stack?: ChartStack;
  format?: NumberStyle;
  currency?: string;
  labels: string[];
  series: ChartSeries[];
  highlight?: number;
  details?: Detail[];
}

/** From the accent toward the background, so that no slice competes with the first one. */
function sliceColors(count: number, { theme }: LayoutContext): string[] {
  return Array.from({ length: count }, (_, i) =>
    mix(theme.accent, theme.background[1], (i / Math.max(count, 4)) * 0.85),
  );
}

function colorsOf(
  type: ChartType,
  labels: string[],
  series: ChartSeries[],
  highlight: number | undefined,
  ctx: LayoutContext,
): string[] {
  const { accent, neutral, text } = ctx.theme;
  if (isRound(type))
    return highlight
      ? labels.map((_, i) =>
          i === highlight - 1 ? accent : mix(neutral, ctx.theme.background[1], (i / labels.length) * 0.6),
        )
      : sliceColors(labels.length, ctx);
  if (type === 'area' || series.length > 1)
    return seriesColors(ctx.theme.series, [
      accent,
      text,
      neutral,
      mix(accent, neutral, 0.5),
      mix(accent, text, 0.45),
    ]).slice(0, series.length);
  return labels.map((_, i) => (type === 'line' || !highlight || highlight === i + 1 ? accent : neutral));
}

/** An area only makes sense stacked, and one series has nothing to stack with. */
function stackOf(type: ChartType, { stack, series }: ChartProps): ChartStack {
  if (type === 'area') return stack === 'percent' ? 'percent' : 'stacked';
  return (type === 'bar' || type === 'column') && series.length > 1 ? (stack ?? 'none') : 'none';
}

/** Each value as a share of the total of its label. */
function toShares(series: ChartSeries[]): ChartSeries[] {
  const totals = series[0].values.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0) || 1);
  return series.map((s) => ({
    ...s,
    values: s.values.map((v, i) => Math.round((v * 1000) / totals[i]) / 10),
  }));
}

/** What is wrong with the numbers, if anything. */
function* chartProblems(type: ChartType, props: ChartProps): Generator<[path: string, message: string]> {
  const { labels, series, highlight } = props;
  const isStacked = stackOf(type, props) !== 'none';
  for (const [i, s] of series.entries()) {
    if (s.values.length !== labels.length)
      yield [`series.${i}`, `has ${s.values.length} values and the chart has ${labels.length} labels`];
  }
  if (highlight !== undefined && highlight > labels.length)
    yield ['highlight', `points at label ${highlight} and the chart has ${labels.length}`];
  if (type === 'area' && labels.length < MIN_AREA_LABELS)
    yield ['labels', `an area needs at least ${MIN_AREA_LABELS} labels in order. Use columns`];
  if (isStacked && series.some((s) => s.values.some((v) => v < 0)))
    yield ['series', 'stacked values cannot be negative'];
  if (!isRound(type)) return;
  if (series.length > 1) yield ['series', 'pie and donut show a single series'];
  if (series[0].values.some((v) => v < 0)) yield ['series', 'pie and donut do not take negative values'];
  if (labels.length > MAX_SLICES)
    yield ['labels', `pie and donut take up to ${MAX_SLICES} slices. Group the smallest ones or use bars`];
}

export const chart: CalculationBlock = {
  about: 'Bar, column, line, area, pie or donut chart, with optional detail for each label',
  reads: ['title', 'type', 'stack', 'format', 'currency', 'labels', 'series', 'highlight', 'details'],
  measure({ props, pathOf, style }, ctx) {
    const data = props as unknown as ChartProps;
    const type = data.type ?? 'bar';
    const { theme, pen, problems, motion } = ctx;
    const report = (path: string, message: string) =>
      problems.push({ target: pen.address(pathOf(path)), message });
    for (const [path, message] of chartProblems(type, data)) report(path, message);

    const formatFor = (values: number[]): NumberFormat => ({
      style: data.format ?? 'number',
      currency: data.currency ?? 'USD',
      language: ctx.language,
      decimals: decimalsFor(values),
    });
    const details = (data.details ?? []).flatMap((detail, i): { label: number; chart: ChartData }[] => {
      const label = data.labels.indexOf(detail.label);
      if (label < 0) report(`details.${i}`, `"${detail.label}" is not a label of the chart`);
      const own: ChartProps = {
        labels: detail.labels,
        series: [{ name: detail.label, values: detail.values }],
      };
      const detailType = detail.type ?? (isRound(type) ? 'bar' : type);
      for (const [path, message] of chartProblems(detailType, own))
        report(`details.${i}.${path.startsWith('series') ? 'values' : path}`, message);
      if (label < 0) return [];
      return [
        {
          label,
          chart: {
            ...own,
            type: detailType,
            stack: 'none',
            title: detail.label,
            colors: colorsOf(detailType, own.labels, own.series, undefined, ctx),
            format: formatFor(detail.values),
          },
        },
      ];
    });
    const stack = stackOf(type, data);
    const series = stack === 'percent' ? toShares(data.series) : data.series;
    const format = formatFor(series.flatMap((s) => s.values));
    const target = pen.address(pathOf('labels').replace(/\.?labels$/, ''));
    return {
      height: 200,
      maxHeight: UNBOUNDED,
      draw: (x, y, w, h) =>
        void pen.add({
          kind: 'chart',
          target,
          x,
          y,
          w,
          h,
          type,
          stack,
          series,
          title: data.title ?? data.series.map((s) => s.name).join(', '),
          labels: data.labels,
          colors: colorsOf(type, data.labels, data.series, data.highlight, ctx),
          format: stack === 'percent' ? { ...format, style: 'percent' } : format,
          details: style.drillDown === false ? [] : details,
          textColor: theme.text,
          mutedColor: theme.muted,
          borderColor: theme.border,
          backgroundColor: theme.background[1],
          ...motion,
        }),
    };
  },
};
