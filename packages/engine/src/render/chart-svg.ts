/** Draws a chart as SVG. Animation comes from classes, so the same drawing serves the screen and the PDF. */
import { textOn } from '../brand/colors.js';
import type { ChartData, ChartElement } from '../layout/scene.js';
import { formatValue } from '../text/locale.js';
import { attributes, round, tag } from './markup.js';

export interface ChartInk {
  text: string;
  muted: string;
  border: string;
  background: string;
}
/** Labels that open something when clicked: position of the label, and what the click says. */
export type Drills = ReadonlyMap<number, { opens: string; hint: string }>;

interface Drawing {
  chart: ChartData;
  ink: ChartInk;
  width: number;
  height: number;
  drills: Drills;
}

export const inkOf = (e: ChartElement): ChartInk => ({
  text: e.textColor,
  muted: e.mutedColor,
  border: e.borderColor,
  background: e.backgroundColor,
});

const LEGEND_HEIGHT = 36;
const CHARACTER = 0.53;
const label = (x: number, y: number, text: string, style: Record<string, string | number>) =>
  tag('text', { x, y, ...style }, tag('tspan', {}, escapeText(text)));
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Sum of the series below a given one, for the same label. */
const below = ({ series }: ChartData, s: number, i: number) =>
  series.slice(0, s).reduce((sum, { values }) => sum + values[i], 0);
const maxMin = (chart: ChartData) => {
  const { series, labels, stack } = chart;
  if (stack !== 'none') {
    const max = stack === 'percent' ? 100 : Math.max(...labels.map((_, i) => below(chart, series.length, i)));
    return { max, min: 0, span: max || 1 };
  }
  const values = series.flatMap((s) => s.values);
  const [max, min] = [Math.max(0, ...values), Math.min(0, ...values)];
  return { max, min, span: max - min || 1 };
};
const colorOf = ({ series, colors }: ChartData, s: number, i: number) =>
  series.length === 1 ? colors[i] : colors[s];

/** Wraps what belongs to a label, making it a button when the label opens a detail. */
function group(
  { drills, chart }: Drawing,
  index: number,
  content: string,
  hitArea: Record<string, number>,
): string {
  const drill = drills.get(index);
  if (!drill) return content;
  const button = {
    class: 'drill',
    'data-open': drill.opens,
    tabindex: 0,
    role: 'button',
    'aria-label': `${chart.labels[index]}, ${drill.hint}`,
  };
  return tag(
    'g',
    button,
    `${tag('rect', { class: 'hit', rx: 8, fill: 'transparent', ...hitArea })}${content}`,
  );
}
/** The small plus sign that tells there is more behind a label. */
const plus = (x: number, y: number, { ink }: Drawing) =>
  tag('path', {
    class: 'plus',
    d: `M${round(x - 4)} ${round(y)}h8M${round(x)} ${round(y - 4)}v8`,
    stroke: ink.muted,
    'stroke-width': 1.6,
    fill: 'none',
  });

function legend({ chart, ink }: Drawing): string {
  if (chart.series.length === 1) return '';
  let x = 0;
  return chart.series
    .map((s, i) => {
      const at = x;
      x += 60 + s.name.length * 9;
      return (
        tag('rect', { x: at, y: 4, width: 14, height: 14, rx: 3, fill: chart.colors[i] }) +
        label(at + 22, 17, s.name, { fill: ink.muted, 'font-size': 16 })
      );
    })
    .join('');
}

/** The value inside a stacked part, only when there is room for it. */
function partLabel(
  { chart }: Drawing,
  series: number,
  value: number,
  x: number,
  y: number,
  room: number,
): string {
  const text = formatValue(value, chart.format);
  if (text.length * 15 * CHARACTER + 8 > room) return '';
  return label(x, y, text, {
    class: 'late',
    fill: textOn(chart.colors[series]),
    'font-size': 15,
    'font-weight': 600,
    'text-anchor': 'middle',
  });
}

/** Stacked bands, one per series, with the first one at the bottom. */
function areas({ chart, width }: Drawing, slot: number, yOf: (value: number) => number): string {
  const last = chart.labels.length - 1;
  const xOf = (i: number) => (i === 0 ? 0 : i === last ? width : slot * (i + 0.5));
  return chart.series
    .map((_, k) => {
      const edge = (series: number) =>
        chart.labels.map((_, i) => `${round(xOf(i))} ${round(yOf(below(chart, series, i)))}`);
      return tag('path', {
        class: 'late',
        d: `M${[...edge(k + 1), ...edge(k).reverse()].join('L')}Z`,
        fill: chart.colors[k],
      });
    })
    .join('');
}

function bars(d: Drawing): string {
  const { chart, ink, width, height, drills } = d;
  const { min, span } = maxMin(chart);
  const top = chart.series.length > 1 ? LEGEND_HEIGHT : 0;
  const longest = Math.max(...chart.labels.map((text) => text.length));
  const labelWidth = Math.min(width * 0.36, longest * 18 * CHARACTER + (drills.size ? 40 : 20));
  const room = width - labelWidth - 100;
  const rowHeight = (height - top) / chart.labels.length;
  const isStacked = chart.stack !== 'none';
  const lanes = isStacked ? 1 : chart.series.length;
  const thickness = Math.min(46, (rowHeight * 0.66) / lanes);
  const zero = labelWidth + (-min / span) * room;
  return chart.labels
    .map((text, i) => {
      const middle = top + rowHeight * (i + 0.5);
      let content = label(0, middle + 6, text, { fill: ink.text, 'font-size': 18 });
      if (drills.has(i)) content += plus(text.length * 18 * CHARACTER + 16, middle, d);
      chart.series.forEach((s, k) => {
        const value = s.values[i];
        const length = (Math.abs(value) / span) * room;
        if (isStacked) {
          const x = labelWidth + (below(chart, k, i) / span) * room;
          content += tag('rect', {
            class: 'grow-x',
            style: `--n:${i}`,
            x,
            y: middle - thickness / 2,
            width: length,
            height: thickness,
            fill: chart.colors[k],
            stroke: ink.background,
            'stroke-width': 1.5,
          });
          content += partLabel(d, k, value, x + length / 2, middle + 5, length);
          return;
        }
        const y = middle - (thickness * lanes) / 2 + k * thickness;
        content += tag('rect', {
          class: 'grow-x',
          style: `--n:${i}`,
          x: value < 0 ? zero - length : zero,
          y: y + 2,
          width: length,
          height: thickness - 4,
          rx: 4,
          fill: colorOf(chart, k, i),
        });
        content += label(
          (value < 0 ? zero : zero + length) + 10,
          y + thickness / 2 + 6,
          formatValue(value, chart.format),
          {
            class: 'late',
            fill: ink.text,
            'font-size': chart.series.length > 1 ? 15 : 19,
            'font-weight': 600,
          },
        );
      });
      return group(d, i, content, { x: -8, y: middle - rowHeight / 2, width: width + 16, height: rowHeight });
    })
    .join('');
}

function columnsOrLine(d: Drawing): string {
  const { chart, ink, width, height, drills } = d;
  const { max, span } = maxMin(chart);
  const { series, labels } = chart;
  const top = (series.length > 1 ? LEGEND_HEIGHT : 0) + 34;
  const base = height - 36;
  const slot = width / labels.length;
  const yOf = (value: number) => top + ((max - value) / span) * (base - top);
  const axis = tag('line', {
    x1: 0,
    x2: width,
    y1: yOf(0),
    y2: yOf(0),
    stroke: ink.border,
    'stroke-width': 1.5,
  });
  const lines =
    chart.type !== 'line'
      ? ''
      : series
          .map((s, k) => {
            const points = s.values.map((v, i) => `${round(slot * (i + 0.5))} ${round(yOf(v))}`).join('L');
            return tag('path', {
              class: 'trace',
              pathLength: 1,
              d: `M${points}`,
              fill: 'none',
              stroke: chart.colors[k],
              'stroke-width': 4,
              'stroke-linejoin': 'round',
              'stroke-linecap': 'round',
            });
          })
          .join('');

  const slots = labels.map((text, i) => {
    const center = slot * (i + 0.5);
    let content = label(center, height - 8, text, {
      fill: ink.muted,
      'font-size': 16,
      'text-anchor': 'middle',
    });
    if (drills.has(i)) content += plus(center + (text.length * 16 * CHARACTER) / 2 + 12, height - 13, d);
    if (chart.type !== 'area')
      series.forEach((s, k) => {
        if (chart.stack !== 'none') {
          const [base, height, w] = [
            below(chart, k, i),
            yOf(0) - yOf(s.values[i]),
            Math.min(120, slot * 0.64),
          ];
          const y = yOf(base + s.values[i]);
          content += tag('rect', {
            class: 'grow-y',
            style: `--n:${i}`,
            x: center - w / 2,
            y,
            width: w,
            height,
            fill: chart.colors[k],
            stroke: ink.background,
            'stroke-width': 1.5,
          });
          if (height > 22) content += partLabel(d, k, s.values[i], center, y + height / 2 + 5, w);
          return;
        }
        const y = yOf(s.values[i]);
        const value = formatValue(s.values[i], chart.format);
        if (chart.type === 'line') {
          const isLast = i === labels.length - 1;
          if (series.length > 1 && !isLast) return;
          content += tag('circle', { class: 'late', cx: center, cy: y, r: 6, fill: chart.colors[k] });
          content += label(center, y - 16, value, {
            class: 'late',
            fill: ink.text,
            'font-size': 17,
            'font-weight': 600,
            'text-anchor': 'middle',
          });
          return;
        }
        const w = Math.min(96, (slot * 0.64) / series.length);
        const x = center - (w * series.length) / 2 + k * w;
        content += tag('rect', {
          class: 'grow-y',
          style: `--n:${i}`,
          x: x + 2,
          y: Math.min(y, yOf(0)),
          width: w - 4,
          height: Math.abs(y - yOf(0)),
          rx: 4,
          fill: colorOf(chart, k, i),
        });
        content += label(x + w / 2, Math.min(y, yOf(0)) - 10, value, {
          class: 'late',
          fill: ink.text,
          'font-size': series.length > 1 ? 14 : 19,
          'font-weight': 600,
          'text-anchor': 'middle',
        });
      });
    return group(d, i, content, { x: slot * i, y: 0, width: slot, height });
  });
  return (chart.type === 'area' ? areas(d, slot, yOf) : '') + axis + lines + slots.join('');
}

/** Pie or donut on the left, and a legend with the values on the right. */
function slices(d: Drawing): string {
  const { chart, ink, width, height, drills } = d;
  const [{ values }] = chart.series;
  const total = values.reduce((a, b) => a + b, 0) || 1;
  const radius = Math.min(height / 2 - 4, width * 0.24);
  const hole = chart.type === 'donut' ? radius * 0.6 : 0;
  const [cx, cy] = [radius + 8, height / 2];
  const point = (turn: number, r: number) =>
    `${round(cx + r * Math.sin(turn * 2 * Math.PI))} ${round(cy - r * Math.cos(turn * 2 * Math.PI))}`;
  const legendX = cx + radius + Math.min(64, width * 0.07);
  const rowHeight = Math.min(48, height / values.length);
  const legendTop = cy - (rowHeight * values.length) / 2;
  let turn = 0;
  return values
    .map((value, i) => {
      // A full circle cannot be a single arc, so the last hair of it is left out.
      const [from, to] = [turn, turn + Math.min(value / total, 0.99999)];
      turn += value / total;
      const large = to - from > 0.5 ? 1 : 0;
      const inner = hole
        ? `L${point(to, hole)}A${round(hole)} ${round(hole)} 0 ${large} 0 ${point(from, hole)}`
        : `L${round(cx)} ${round(cy)}`;
      const path = `M${point(from, radius)}A${round(radius)} ${round(radius)} 0 ${large} 1 ${point(to, radius)}${inner}Z`;
      const y = legendTop + rowHeight * (i + 0.5);
      const text = chart.labels[i];
      const content =
        tag('path', {
          class: 'slice',
          style: `--n:${i};transform-origin:${round(cx)}px ${round(cy)}px`,
          d: path,
          fill: chart.colors[i],
          stroke: ink.background,
          'stroke-width': 2,
        }) +
        tag('rect', { x: legendX, y: y - 8, width: 16, height: 16, rx: 4, fill: chart.colors[i] }) +
        label(legendX + 28, y + 6, text, { fill: ink.text, 'font-size': 18 }) +
        (drills.has(i) ? plus(legendX + 28 + text.length * 18 * CHARACTER + 14, y, d) : '') +
        label(Math.min(width, legendX + 340), y + 6, formatValue(value, chart.format), {
          fill: ink.text,
          'font-size': 19,
          'font-weight': 600,
          'text-anchor': 'end',
        });
      return group(d, i, content, {
        x: legendX - 10,
        y: y - rowHeight / 2 + 2,
        width: Math.min(width, legendX + 340) - legendX + 20,
        height: rowHeight - 4,
      });
    })
    .join('');
}

/** One sentence with every value, for people who use a screen reader. */
function describe({ title, series, labels, format }: ChartData): string {
  const lines = series.map(
    (s) => `${s.name}: ${s.values.map((v, i) => `${labels[i]} ${formatValue(v, format)}`).join(', ')}`,
  );
  return [title, ...lines].join('. ');
}

export function chartSvg(
  chart: ChartData,
  ink: ChartInk,
  width: number,
  height: number,
  drills: Drills = new Map(),
): string {
  const drawing: Drawing = { chart, ink, width, height, drills };
  const isRound = chart.type === 'pie' || chart.type === 'donut';
  const content = isRound
    ? slices(drawing)
    : legend(drawing) + (chart.type === 'bar' ? bars(drawing) : columnsOrLine(drawing));
  // With buttons inside, the drawing is a group: an "img" would hide them from screen readers.
  const role = drills.size ? 'group' : 'img';
  return `<svg${attributes({ width, height, viewBox: `0 0 ${round(width)} ${round(height)}`, role, 'aria-label': describe(chart) })}>${content}</svg>`;
}
