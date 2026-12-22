import { mix, seriesColors, textOn } from '../brand/colors.js';
import { UNBOUNDED } from '../layout/context.js';
import type { CalculationBlock } from './block.js';

interface CalendarProps {
  month: string;
  week?: number;
  entries: { date: string; title: string; category?: string }[];
  categories?: string[];
  firstDay?: 'sunday' | 'monday';
}
const DAY = 86_400_000;
const [HEADER, NUMBER, LEGEND, MINIMUM_ROW] = [28, 20, 28, 56];
const ENTRY = { size: 13, height: 20, gap: 2 };

/** Dates are always in UTC, so the calendar is the same wherever it is drawn. */
const parse = (date: string) => {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date ? undefined : time;
};

/** A month, or one week of it, with what happens on each day. */
export const calendar: CalculationBlock = {
  about: 'A month or a week, with entries on their days and a color per category',
  reads: ['month', 'week', 'entries', 'categories', 'firstDay'],
  measure({ props, pathOf }, ctx, width) {
    const { month, week, entries, categories = [], firstDay = 'sunday' } = props as unknown as CalendarProps;
    const { pen, problems, theme, sizes, motion, language } = ctx;
    const report = (path: string, message: string) =>
      problems.push({ target: pen.address(pathOf(path)), message });
    const start = parse(`${month}-01`);
    if (start === undefined) {
      report('month', 'must be a year and a month, such as 2027-03');
      return null;
    }
    const isInMonth = (time: number) => new Date(time).toISOString().startsWith(month);
    const shift = (new Date(start).getUTCDay() - (firstDay === 'monday' ? 1 : 0) + 7) % 7;
    const first = start - shift * DAY;
    const weeks = Array.from({ length: 6 }, (_, i) => first + i * 7 * DAY).filter(
      (time) => isInMonth(time) || isInMonth(time + 6 * DAY),
    );
    if (week !== undefined && week > weeks.length)
      report('week', `is ${week} and the month has ${weeks.length} weeks`);
    const shown = week === undefined ? weeks : weeks.slice(week - 1, week);
    const byDay = new Map<number, number[]>();
    entries.forEach(({ date, category }, i) => {
      const time = parse(date);
      if (time === undefined || !isInMonth(time))
        return void report(`entries.${i}.date`, `must be a day of ${month}, such as ${month}-15`);
      if (category !== undefined && !categories.includes(category))
        report(`entries.${i}.category`, `"${category}" is not in the categories`);
      if (!shown.some((from) => time >= from && time < from + 7 * DAY))
        return void report(`entries.${i}.date`, 'is not in the week shown');
      byDay.set(time, [...(byDay.get(time) ?? []), i]);
    });
    const { accent, neutral, text, background } = theme;
    const palette = seriesColors(theme.series, [
      accent,
      text,
      neutral,
      mix(accent, background[1], 0.55),
      mix(accent, text, 0.5),
    ]);
    const colorOfEntry = (category?: string) => palette[Math.max(0, categories.indexOf(category ?? ''))];
    const most = Math.max(1, ...[...byDay.values()].map((day) => day.length));
    const row = Math.max(MINIMUM_ROW, NUMBER + most * (ENTRY.height + ENTRY.gap) + 4);
    const legend = categories.length ? LEGEND : 0;
    const w = width / 7;
    return {
      height: HEADER + shown.length * row + legend,
      maxHeight: week === undefined ? UNBOUNDED : HEADER + Math.max(row, 360) + legend,
      draw: (x, y, _, h) => {
        const rowHeight = (h - HEADER - legend) / Math.max(1, shown.length);
        const weekday = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
        for (let d = 0; d < 7; d++) {
          const name = {
            text: weekday.format(first + d * DAY).replace('.', ''),
            size: sizes.small,
            weight: 600,
            color: theme.muted,
          };
          pen.text(undefined, x + d * w, y, w, [name], { h: HEADER, valign: 'middle', pad: [0, 0, 0, 8] });
        }
        shown.forEach((from, r) => {
          const top = y + HEADER + r * rowHeight;
          pen.line(x, top, x + width, top, { color: theme.border, weight: 1 });
          for (let d = 0; d < 7; d++) {
            const time = from + d * DAY;
            if (!isInMonth(time)) continue;
            const left = x + d * w;
            const number = {
              text: String(new Date(time).getUTCDate()),
              size: 13,
              weight: 600,
              color: theme.muted,
              lineHeight: 1.2,
            };
            pen.text(undefined, left, top, w, [number], { h: NUMBER, valign: 'middle', pad: [0, 0, 0, 8] });
            (byDay.get(time) ?? []).forEach((i, n) => {
              const { title, category } = entries[i];
              const fill = colorOfEntry(category);
              const words = {
                text: title,
                size: ENTRY.size,
                weight: 500,
                color: textOn(fill),
                lineHeight: 1.2,
              };
              pen.text(
                pathOf(`entries.${i}`),
                left + 4,
                top + NUMBER + n * (ENTRY.height + ENTRY.gap),
                w - 8,
                [words],
                {
                  ...motion,
                  order: (motion.order ?? 0) + r,
                  h: ENTRY.height,
                  valign: 'middle',
                  pad: [0, 4, 0, 7],
                  radius: 5,
                  fill,
                },
              );
            });
          }
        });
        pen.line(x, y + h - legend, x + width, y + h - legend, { color: theme.border, weight: 1 });
        let left = x;
        categories.forEach((name, i) => {
          const wide = pen.text(undefined, left, y + h - 18, 14, [], {
            h: 14,
            radius: 4,
            fill: palette[i],
          }).w;
          const label = { text: name, size: sizes.small - 1, color: theme.muted, lineHeight: 1.2 };
          const labelWidth = Math.ceil(ctx.text.width(name, label.size) / 0.95) + 4;
          pen.text(pathOf(`categories.${i}`), left + wide + 8, y + h - 21, labelWidth, [label], {
            h: 20,
            valign: 'middle',
          });
          left += wide + labelWidth + 32;
        });
      },
    };
  },
};
