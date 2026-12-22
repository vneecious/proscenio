import { boxFromOptions, drawBox } from '../layout/box.js';
import { colorOf, type LayoutContext } from '../layout/context.js';
import type { Insets } from '../layout/scene.js';
import type { Paragraph } from '../text/measure.js';
import type { CalculationBlock } from './block.js';

const PAD: Insets = [9, 12, 9, 15];
const [MAX_COLUMNS, MAX_BOX_WIDTH, MIN_BOX_HEIGHT, MIN_GAP, MAX_GAP] = [6, 280, 50, 10, 30];

interface NetworkNode {
  id: string;
  title: string;
  text?: string;
  highlight?: boolean;
}
interface Link {
  from: string;
  to: string;
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Column of each box: the longest path from a box nothing points at. Returns null when the links form a circle. */
export function assignColumns(ids: string[], links: Link[]): Map<string, number> | null {
  const columns = new Map(ids.map((id) => [id, 0]));
  for (let round = 0; round <= ids.length; round++) {
    let changed = false;
    for (const { from, to } of links) {
      if (columns.get(to)! > columns.get(from)!) continue;
      columns.set(to, columns.get(from)! + 1);
      changed = true;
    }
    if (!changed) return columns;
  }
  return null;
}

/** Orders each column by the position of the boxes that point at it, so that lines cross less. */
function orderColumns(nodes: NetworkNode[], links: Link[], columns: Map<string, number>): NetworkNode[][] {
  const position = new Map(nodes.map((n, i) => [n.id, i]));
  const sources = (id: string) => links.filter((l) => l.to === id).map((l) => position.get(l.from)!);
  return Array.from({ length: Math.max(...columns.values()) + 1 }, (_, c) => {
    const ranked = nodes
      .filter((n) => columns.get(n.id) === c)
      .map((n) => ({ n, rank: sources(n.id).length ? average(sources(n.id)) : position.get(n.id)! }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ n }) => n);
    ranked.forEach((n, i) => position.set(n.id, i));
    return ranked;
  });
}

/** Boxes linked in any way that has a direction. Positions are calculated from the links. */
export const network: CalculationBlock = {
  about: 'Boxes joined by lines, where one box may receive from many',
  reads: ['nodes', 'links'],
  measure({ props, pathOf, style }, ctx, width) {
    const nodes = props.nodes as NetworkNode[];
    const links = props.links as Link[];
    const { pen, problems, sizes, text } = ctx;
    const fail = (path: string, message: string) => {
      problems.push({ target: pen.address(pathOf(path)), message });
      return null;
    };
    const ids = nodes.map((n) => n.id);
    for (const [i, link] of links.entries()) {
      const missing = [link.from, link.to].find((id) => !ids.includes(id));
      if (missing) return fail(`links.${i}`, `refers to the box "${missing}", which does not exist`);
    }
    const columnOf = assignColumns(ids, links);
    if (!columnOf) return fail('links', 'form a circle between the boxes');
    const columns = orderColumns(nodes, links, columnOf);
    if (columns.length > MAX_COLUMNS)
      return fail('links', `make ${columns.length} columns and up to ${MAX_COLUMNS} fit`);

    const gapX = columns.length > 4 ? 48 : 64;
    const w = Math.round(Math.min(MAX_BOX_WIDTH, (width - gapX * (columns.length - 1)) / columns.length));
    const contentOf = (n: NetworkNode): Paragraph[] => {
      const inside: LayoutContext = { ...ctx, surface: boxFromOptions(style, !!n.highlight, ctx).surface };
      const title = {
        text: n.title,
        size: sizes.small + 2,
        weight: 600,
        color: colorOf('text', inside),
        lineHeight: 1.2,
        gap: 2,
      };
      return n.text
        ? [title, { text: n.text, size: sizes.small - 1, color: colorOf('muted', inside), lineHeight: 1.28 }]
        : [title];
    };
    const heights = columns.map((column) =>
      Math.ceil(
        Math.max(
          MIN_BOX_HEIGHT,
          ...column.map((n) => text.height(contentOf(n), w - PAD[1] - PAD[3]) + PAD[0] + PAD[2]),
        ),
      ),
    );
    const needed = (gap: number) =>
      Math.max(...columns.map((column, i) => heights[i] * column.length + gap * (column.length - 1)));

    return {
      height: needed(MIN_GAP),
      maxHeight: needed(MAX_GAP),
      draw: (x, y, _, h) => {
        const left = x + (width - (w * columns.length + gapX * (columns.length - 1))) / 2;
        const boxIds = new Map(ids.map((id) => [id, pen.newId()]));
        const centers = new Map<string, number>();
        for (const { from, to } of links) {
          pen.add({
            kind: 'connection',
            from: boxIds.get(from)!,
            to: boxIds.get(to)!,
            color: colorOf('neutral', ctx),
            weight: 2.5,
            step: columnOf.get(to)! - 1,
          });
        }
        columns.forEach((column, c) => {
          const boxHeight = heights[c];
          const gap =
            column.length > 1 ? Math.min(MAX_GAP, (h - boxHeight * column.length) / (column.length - 1)) : 0;
          const total = boxHeight * column.length + gap * (column.length - 1);
          const sources = column.flatMap((n) =>
            links.filter((l) => l.to === n.id).map((l) => centers.get(l.from)!),
          );
          const middle = sources.length ? average(sources) : y + h / 2;
          const top = Math.min(y + h - total, Math.max(y, middle - total / 2));
          column.forEach((n, i) => {
            const rect = {
              x: Math.round(left + c * (w + gapX)),
              y: Math.round(top + i * (boxHeight + gap)),
              w,
              h: boxHeight,
            };
            centers.set(n.id, rect.y + boxHeight / 2);
            const motion = c ? { step: c - 1 } : { order: 0 };
            drawBox(
              boxFromOptions(style, !!n.highlight, ctx, 10),
              rect,
              {
                path: pathOf(`nodes.${n.id}`),
                paragraphs: contentOf(n),
                pad: PAD,
                valign: 'middle',
                motion,
                id: boxIds.get(n.id),
              },
              ctx,
            );
          });
        });
      },
    };
  },
};
