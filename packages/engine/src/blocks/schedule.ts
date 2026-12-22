import { cornerRadius } from '../layout/box.js';
import { polygon } from '../layout/shapes.js';
import { labelsFor } from '../text/locale.js';
import type { CalculationBlock } from './block.js';
import { drawRating, type Rating } from './symbols.js';

const [NAME_WIDTH, HEADER_HEIGHT, MINIMUM_ROW, MAXIMUM_ROW] = [250, 40, 40, 62];
const [PHASE_HEIGHT, MILESTONE_HEIGHT, TODAY_HEIGHT, STATUS_WIDTH] = [32, 34, 22, 150];
const DIAMOND = 16;

type Status = 'done' | 'on-track' | 'at-risk' | 'late';
interface Track {
  name: string;
  text?: string;
  start: number;
  end: number;
  highlight?: boolean;
  progress?: number;
  status?: Status;
}
interface ScheduleProps {
  periods: string[];
  tracks: Track[];
  phases?: { name: string; start: number; end: number }[];
  milestones?: { label: string; period: number }[];
  today?: number;
}
const MARKS: Record<Status, Rating> = {
  done: 'good',
  'on-track': 'good',
  'at-risk': 'attention',
  late: 'problem',
};

/** Bars over periods, one row per track. For a status report, it also shows phases, milestones, progress and today. */
export const schedule: CalculationBlock = {
  about:
    'Bars over a row of periods, one line per track, with optional phases, milestones, progress and status',
  reads: ['periods', 'tracks', 'phases', 'milestones', 'today'],
  measure({ props, pathOf, style }, ctx, width) {
    const { periods, tracks, phases = [], milestones = [], today } = props as unknown as ScheduleProps;
    const { theme, sizes, pen, motion } = ctx;
    const labels = labelsFor(ctx.language);
    const hasStatus = tracks.some(({ status }) => status);
    const chartWidth = width - NAME_WIDTH - (hasStatus ? STATUS_WIDTH : 0);
    const w = chartWidth / periods.length;
    const rule = { color: theme.border, weight: 1 };
    const report = (path: string, message: string) =>
      ctx.problems.push({ target: pen.address(pathOf(path)), message });
    for (const [list, items] of Object.entries({ tracks, phases }))
      items.forEach(({ start, end }, i) => {
        if (end < start || end > periods.length)
          report(`${list}.${i}`, `must start before it ends, within the ${periods.length} periods`);
      });
    milestones.forEach(({ period }, i) => {
      if (period > periods.length) report(`milestones.${i}`, `must be within the ${periods.length} periods`);
    });
    if (today !== undefined && today >= periods.length + 1)
      report(
        'today',
        `must be within the ${periods.length} periods, such as 2.5 for the middle of the second`,
      );

    const above = (today === undefined ? 0 : TODAY_HEIGHT) + (phases.length ? PHASE_HEIGHT : 0);
    const head = above + HEADER_HEIGHT + (milestones.length ? MILESTONE_HEIGHT : 0);
    return {
      height: head + MINIMUM_ROW * tracks.length,
      maxHeight: head + MAXIMUM_ROW * tracks.length,
      draw: (x, y, _, h) => {
        const left = x + NAME_WIDTH;
        const bottom = y + h;
        const rowHeight = (h - head) / tracks.length;
        const phaseTop = y + (today === undefined ? 0 : TODAY_HEIGHT);
        phases.forEach(({ name, start, end }, i) =>
          pen.text(
            pathOf(`phases.${i}`),
            left + (start - 1) * w + 2,
            phaseTop,
            (end - start + 1) * w - 4,
            [{ text: name, size: sizes.small, weight: 600, color: theme.onTableHeader, lineHeight: 1.1 }],
            {
              h: PHASE_HEIGHT - 6,
              valign: 'middle',
              pad: [0, 6, 0, 10],
              fill: theme.tableHeader,
              radius: cornerRadius(style.corners, ctx, 6),
            },
          ),
        );
        const periodTop = y + above;
        periods.forEach((text, i) => {
          pen.text(
            pathOf(`periods.${i}`),
            left + i * w,
            periodTop,
            w,
            [{ text, size: sizes.small, weight: 600, color: theme.muted }],
            { h: 32, valign: 'middle', pad: [0, 4, 0, 8] },
          );
          pen.line(left + i * w, periodTop, left + i * w, bottom, rule);
        });
        drawMilestones(left, periodTop + HEADER_HEIGHT);
        tracks.forEach((track, i) => drawTrack(track, i, x, y + head + i * rowHeight, rowHeight));
        if (today === undefined) return;
        const at = left + (today - 1) * w;
        pen.line(at, y + TODAY_HEIGHT - 2, at, bottom, { color: theme.accentText, weight: 2 });
        const word = {
          text: labels.today,
          size: 13,
          weight: 600,
          color: theme.accentText,
          center: true,
          lineHeight: 1.2,
        };
        pen.text(pathOf('today'), at - 40, y, 80, [word], { h: TODAY_HEIGHT - 2, valign: 'middle' });
      },
    };

    function drawMilestones(left: number, top: number): void {
      if (!milestones.length) return;

      const half = DIAMOND / 2;
      const sorted = [...milestones.keys()].sort((a, b) => milestones[a].period - milestones[b].period);
      const at = sorted.map((i) => left + (milestones[i].period - 0.5) * w - half);
      let free = left;
      sorted.forEach((i, n) => {
        const { label } = milestones[i];
        const own = { ...motion, order: (motion.order ?? 0) + n };
        pen.add({
          kind: 'path',
          ...own,
          ...{ x: at[n], y: top + 6, w: DIAMOND, h: DIAMOND },
          commands: polygon([
            [half, 0],
            [DIAMOND, half],
            [half, DIAMOND],
            [0, half],
          ]),
          fill: theme.accentText,
        });
        const words = { text: label, size: 13, weight: 600, color: theme.text, lineHeight: 1.1 };
        const needed = Math.ceil(ctx.text.width(label, words.size, words.weight) / 0.95) + 2;
        const after = at[n] + DIAMOND + 5;
        const room = (at[n + 1] ?? left + chartWidth) - after - 4;
        // The label goes after its mark or, when the next one is too close, before it.
        const isBefore = needed > room && at[n] - 5 - needed >= free;
        const area = isBefore ? { x: at[n] - 5 - needed, w: needed } : { x: after, w: Math.max(20, room) };
        pen.text(pathOf(`milestones.${i}`), area.x, top, area.w, [words], {
          ...own,
          h: MILESTONE_HEIGHT - 4,
          valign: 'middle',
        });
        free = isBefore ? at[n] + DIAMOND : after + Math.min(needed, area.w);
      });
    }

    function drawTrack(track: Track, i: number, x: number, top: number, rowHeight: number): void {
      const left = x + NAME_WIDTH;
      const own = { ...motion, order: (motion.order ?? 0) + i };
      const hasProgress = track.progress !== undefined;
      const isStrong = track.highlight && !hasProgress;
      const color = isStrong ? theme.onAccent : theme.text;
      pen.line(x, top, x + width, top, rule);
      pen.text(
        pathOf(`tracks.${i}.name`),
        x,
        top,
        NAME_WIDTH - 16,
        [{ text: track.name, size: sizes.small + 1, weight: 600, color: theme.text, lineHeight: 1.2 }],
        { h: rowHeight, valign: 'middle' },
      );
      const radius = cornerRadius(style.corners, ctx, 8);
      const box = {
        x: left + (track.start - 1) * w + 4,
        w: Math.max(8, (track.end - track.start + 1) * w - 8),
      };
      const written = track.text ?? (hasProgress ? `${Math.round(track.progress!)}%` : undefined);
      const bar = written ? [{ text: written, size: sizes.small, weight: 600, color, lineHeight: 1.15 }] : [];
      const place = { h: rowHeight - 16, valign: 'middle' as const, radius };
      pen.text(pathOf(`tracks.${i}`), box.x, top + 8, box.w, bar, {
        ...own,
        ...place,
        wipe: true,
        pad: hasProgress ? [0, 8, 6, 12] : [0, 8, 0, 12],
        fill: isStrong ? theme.accent : theme.border,
      });
      if (track.progress) {
        // A strip at the foot of the bar, so that the text above it stays legible at any share.
        const strip = { ...own, h: 6, fill: theme.accent, wipe: true, radius: 3 };
        pen.text(
          undefined,
          box.x,
          top + rowHeight - 14,
          Math.max(6, (box.w * track.progress) / 100),
          [],
          strip,
        );
      }
      if (!track.status) return;
      const status = left + chartWidth + 16;
      drawRating(ctx, MARKS[track.status], status, top + (rowHeight - 20) / 2, 20, own);
      const words = {
        text: labels[track.status],
        size: sizes.small,
        weight: 500,
        color: theme.text,
        lineHeight: 1.15,
      };
      pen.text(pathOf(`tracks.${i}.status`), status + 28, top, STATUS_WIDTH - 44, [words], {
        ...own,
        h: rowHeight,
        valign: 'middle',
      });
    }
  },
};
