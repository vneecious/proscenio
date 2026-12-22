/**
 * A tree of any shape. Instead of one fixed design, it tries several, from the largest font to the smallest, and keeps
 * the first that fits: top-down, sideways, top-down with stacked leaves and, at last, an indented list in columns.
 */
import { boxFromOptions, drawBox } from '../layout/box.js';
import { colorOf, fixedBlock, type Block, type LayoutContext } from '../layout/context.js';
import type { Insets, Motion } from '../layout/scene.js';
import type { Paragraph } from '../text/measure.js';
import type { BlockInput, CalculationBlock } from './block.js';

const PAD: Insets = [8, 10, 8, 10];
const [MIN_BOX_FONT, MIN_LIST_FONT, MAX_LIST_COLUMNS] = [12, 11, 5];
const [LEVEL_GAP, LINE_DROP, LEAF_INDENT, LEAF_GAP] = [38, 19, 18, 7];
/** A box narrower than this many times the font size reads badly. */
const MIN_WIDTH_IN_FONTS = 7;

interface TreeItem {
  id: string;
  title: string;
  text?: string;
  parent?: string;
  highlight?: boolean;
}
interface TreeNode {
  item: TreeItem;
  parent?: TreeNode;
  children: TreeNode[];
  level: number;
}
type Design = (fontSize: number) => Block | null;

/** Links items to their parents. Returns a message when the data is not a tree. */
export function buildTree(
  items: TreeItem[],
): { roots: TreeNode[]; nodes: TreeNode[] } | { path: string; message: string } {
  const byId = new Map(items.map((item): [string, TreeNode] => [item.id, { item, children: [], level: 0 }]));
  const roots: TreeNode[] = [];
  for (const node of byId.values()) {
    if (!node.item.parent) {
      roots.push(node);
      continue;
    }
    node.parent = byId.get(node.item.parent);
    if (!node.parent)
      return {
        path: `nodes.${node.item.id}`,
        message: `has the parent "${node.item.parent}", which does not exist`,
      };
    node.parent.children.push(node);
  }
  const nodes: TreeNode[] = [];
  const visit = (node: TreeNode, level: number) => {
    node.level = level;
    nodes.push(node);
    for (const child of node.children) visit(child, level + 1);
  };
  for (const root of roots) visit(root, 0);
  if (nodes.length < items.length)
    return { path: 'nodes', message: 'has boxes that are parents of each other, in a circle' };
  return { roots, nodes };
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

class TreeDesigner {
  private readonly levels: number;
  private readonly hasHighlight: boolean;

  constructor(
    private readonly roots: TreeNode[],
    private readonly nodes: TreeNode[],
    private readonly input: BlockInput,
    private readonly ctx: LayoutContext,
    private readonly width: number,
  ) {
    this.levels = Math.max(...nodes.map((n) => n.level)) + 1;
    this.hasHighlight = nodes.some((n) => n.item.highlight);
  }

  design(): Block | null {
    const { small } = this.ctx.sizes;
    const down: Design = (size) => this.topDown(size, false);
    const stacked: Design = (size) => this.topDown(size, true);
    const aside: Design = (size) => this.sideways(size);
    const designs: Record<string, Design[]> = {
      auto: [down, aside, stacked],
      down: [down, stacked],
      side: [aside],
      list: [],
    };
    for (let size = small + 5; size >= MIN_BOX_FONT; size--) {
      for (const design of designs[String(this.input.style.direction)]) {
        const block = design(size);
        if (block) return block;
      }
    }
    for (let size = small + 1; size >= MIN_LIST_FONT; size--) {
      const block = this.list(size);
      if (block) return block;
    }
    return null;
  }

  /** A single root stands out even when nobody asked for it. */
  private isHighlighted(node: TreeNode): boolean {
    return !!node.item.highlight || (!this.hasHighlight && this.roots.length === 1 && node.level === 0);
  }

  private content(node: TreeNode, size: number): Paragraph[] {
    const inside = { ...this.ctx, surface: this.boxOf(node).surface };
    const title = {
      text: node.item.title,
      size: node.level ? size : size + 1,
      weight: 600,
      color: colorOf('text', inside),
      lineHeight: 1.2,
      gap: 2,
    };
    if (!node.item.text) return [title];
    return [
      title,
      {
        text: node.item.text,
        size: Math.max(12, size - 2),
        color: colorOf('muted', inside),
        lineHeight: 1.25,
      },
    ];
  }

  private boxOf(node: TreeNode) {
    return boxFromOptions(this.input.style, this.isHighlighted(node), this.ctx, 10);
  }

  private boxHeight(node: TreeNode, width: number, size: number): number {
    const text = this.ctx.text.height(this.content(node, size), width - PAD[1] - PAD[3]);
    return Math.ceil(Math.max(size * 2.3, text + PAD[0] + PAD[2]));
  }

  private isReadable(width: number, size: number): boolean {
    if (width < size * MIN_WIDTH_IN_FONTS) return false;
    return this.nodes.every((node) =>
      this.content(node, size).every((p) => !this.ctx.text.wordTooWide(p, width - PAD[1] - PAD[3] - 6)),
    );
  }

  private motionOf = (node: TreeNode): Motion => (node.level ? { step: node.level - 1 } : { order: 0 });
  private pathOf = (node: TreeNode): string => this.input.pathOf(`nodes.${node.item.id}`);

  private drawNode(
    node: TreeNode,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    id: string,
  ): void {
    const rect = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
    drawBox(
      this.boxOf(node),
      rect,
      {
        path: this.pathOf(node),
        paragraphs: this.content(node, size),
        pad: PAD,
        valign: 'middle',
        motion: this.motionOf(node),
        id,
      },
      this.ctx,
    );
  }

  private connect(nodes: TreeNode[], ids: Map<TreeNode, string>, drop?: number): void {
    const color = colorOf('neutral', this.ctx);
    for (const node of nodes) {
      if (!node.parent) continue;
      this.ctx.pen.add({
        kind: 'connection',
        from: ids.get(node.parent)!,
        to: ids.get(node)!,
        color,
        weight: 2,
        drop,
        step: node.level - 1,
      });
    }
  }
  private newIds = () => new Map(this.nodes.map((node) => [node, this.ctx.pen.newId()]));

  /** Root on top. With `stackLeaves`, children that have no children are piled up under their parent. */
  private topDown(size: number, stackLeaves: boolean): Block | null {
    const { width, roots, nodes, ctx } = this;
    const isPile = (n: TreeNode) =>
      stackLeaves && n.children.length > 1 && n.children.every((c) => !c.children.length);
    const slotsOf = (n: TreeNode): number =>
      !n.children.length || isPile(n) ? 1 : sum(n.children.map(slotsOf));
    const slots = sum(roots.map(slotsOf));
    const gap = slots > 9 ? 10 : 18;
    const w = Math.min(270, (width - gap * (slots - 1)) / slots);
    const leafWidth = w - LEAF_INDENT;
    if (!this.isReadable(stackLeaves ? leafWidth : w, size)) return null;

    const inRows = nodes.filter((n) => !(n.parent && isPile(n.parent)));
    const rowHeights: number[] = [];
    for (const n of inRows)
      rowHeights[n.level] = Math.max(rowHeights[n.level] ?? 0, this.boxHeight(n, w, size));
    const tops = rowHeights.map((_, i) => sum(rowHeights.slice(0, i)) + LEVEL_GAP * i);
    const pileTops = new Map<TreeNode, number>();
    let bottom = tops[tops.length - 1] + rowHeights[rowHeights.length - 1];
    for (const n of nodes.filter(isPile)) {
      let y = tops[n.level] + rowHeights[n.level] + 10;
      for (const leaf of n.children) {
        pileTops.set(leaf, y);
        y += this.boxHeight(leaf, leafWidth, size) + LEAF_GAP;
      }
      bottom = Math.max(bottom, y - LEAF_GAP);
    }
    if (bottom > ctx.available) return null;

    // Each leaf, or pile of leaves, takes a slot. A parent is centered over its children.
    const centers = new Map<TreeNode, number>();
    let slot = 0;
    const place = (n: TreeNode) => {
      if (!n.children.length || isPile(n)) return void centers.set(n, slot++ + 0.5);
      n.children.forEach(place);
      centers.set(n, (centers.get(n.children[0])! + centers.get(n.children[n.children.length - 1])!) / 2);
    };
    roots.forEach(place);

    return fixedBlock(bottom, (x0, y0) => {
      const left = x0 + (width - (w * slots + gap * (slots - 1))) / 2;
      const xOf = (n: TreeNode) => left + centers.get(n)! * (w + gap) - gap / 2 - w / 2;
      const ids = this.newIds();
      this.connect(inRows, ids, LINE_DROP);
      for (const n of nodes.filter(isPile))
        this.drawPile(
          n,
          { x: xOf(n), top: y0 + tops[n.level] + rowHeights[n.level], leafWidth, size },
          (leaf) => y0 + pileTops.get(leaf)!,
          ids,
        );
      for (const n of inRows)
        this.drawNode(n, xOf(n), y0 + tops[n.level], w, rowHeights[n.level], size, ids.get(n)!);
    });
  }

  private drawPile(
    parent: TreeNode,
    at: { x: number; top: number; leafWidth: number; size: number },
    topOf: (leaf: TreeNode) => number,
    ids: Map<TreeNode, string>,
  ): void {
    const { pen } = this.ctx;
    const style = { color: colorOf('neutral', this.ctx), weight: 2, step: parent.level };
    const spine = Math.round(at.x) + 7;
    const rows = parent.children.map((leaf) => ({
      leaf,
      y: topOf(leaf),
      h: this.boxHeight(leaf, at.leafWidth, at.size),
    }));
    const last = rows[rows.length - 1];
    pen.line(spine, at.top, spine, Math.round(last.y + last.h / 2), style);
    for (const { leaf, y, h } of rows) {
      const middle = Math.round(y + h / 2);
      pen.line(spine, middle, spine + LEAF_INDENT - 7, middle, style);
      this.drawNode(leaf, at.x + LEAF_INDENT, y, at.leafWidth, h, at.size, ids.get(leaf)!);
    }
  }

  /** Root on the left, one column per level. */
  private sideways(size: number): Block | null {
    const { width, roots, levels, nodes, ctx } = this;
    const gapX = levels > 5 ? 44 : 56;
    const gapY = 9;
    const w = Math.min(290, (width - gapX * (levels - 1)) / levels);
    if (!this.isReadable(w, size)) return null;
    const own = new Map(nodes.map((n) => [n, this.boxHeight(n, w, size)]));
    const inner = (n: TreeNode): number =>
      sum(n.children.map(span)) + gapY * Math.max(0, n.children.length - 1);
    const spans = new Map<TreeNode, number>();
    const span = (n: TreeNode): number => {
      const known = spans.get(n) ?? Math.max(own.get(n)!, inner(n));
      spans.set(n, known);
      return known;
    };
    const height = sum(roots.map(span)) + gapY * (roots.length - 1);
    if (height > ctx.available) return null;
    return fixedBlock(height, (x0, y0) => {
      const left = x0 + (width - (w * levels + gapX * (levels - 1))) / 2;
      const ids = this.newIds();
      this.connect(nodes, ids);
      const place = (n: TreeNode, top: number) => {
        this.drawNode(
          n,
          left + n.level * (w + gapX),
          top + (span(n) - own.get(n)!) / 2,
          w,
          own.get(n)!,
          size,
          ids.get(n)!,
        );
        let y = top + (span(n) - inner(n)) / 2;
        for (const child of n.children) {
          place(child, y);
          y += span(child) + gapY;
        }
      };
      let y = y0;
      for (const root of roots) {
        place(root, y);
        y += span(root) + gapY;
      }
    });
  }

  /** Indented list, for trees with too many boxes to draw. */
  private list(size: number): Block | null {
    const { ctx, nodes, roots, width } = this;
    // A single root heads the list instead of taking a line in the first column.
    const heading = roots.length === 1 && this.levels > 1 ? roots[0] : null;
    const depth = (n: TreeNode) => n.level - (heading ? 1 : 0);
    const headingText = heading
      ? this.content(heading, size + 2).map((p) => ({ ...p, color: colorOf('accentText', ctx) }))
      : [];
    const headingHeight = heading ? Math.ceil(ctx.text.height(headingText, width)) + 12 : 0;
    const available = ctx.available - headingHeight;
    const mainDepth = heading ? 0 : 1;

    const lineOf = (n: TreeNode): Paragraph => {
      const isMain = depth(n) <= mainDepth;
      const title = n.children.length ? `**${n.item.title}**` : n.item.title;
      const color = !isMain ? 'muted' : depth(n) === 0 && !heading ? 'accentText' : 'text';
      return {
        text: n.item.text ? `${title}: ${n.item.text}` : title,
        size: isMain ? size + 1 : size,
        color: colorOf(color, ctx),
        lineHeight: 1.25,
      };
    };
    for (let count = 1; count <= MAX_LIST_COLUMNS; count++) {
      const gap = 28;
      const w = (width - gap * (count - 1)) / count;
      const lines = nodes
        .filter((n) => n !== heading)
        .map((node) => {
          const indent = depth(node) * size;
          const p = lineOf(node);
          return {
            node,
            p,
            indent,
            h: Math.ceil(ctx.text.height([p], w - indent)) + (depth(node) <= mainDepth ? 8 : 4),
          };
        });
      if (lines.some(({ p, indent }) => ctx.text.wordTooWide({ ...p, weight: 600 }, w - indent))) return null;
      const columns = this.breakColumns(lines, (l) => depth(l.node) <= mainDepth, available);
      if (columns.length > count) continue;
      const height = headingHeight + Math.max(...columns.map((column) => sum(column.map((l) => l.h))));
      return fixedBlock(height, (x0, y0) => {
        if (heading) ctx.pen.text(this.pathOf(heading), x0, y0, width, headingText, { order: 0 });
        columns.forEach((column, c) => {
          let y = y0 + headingHeight;
          for (const { node, p, indent, h } of column) {
            ctx.pen.text(this.pathOf(node), x0 + c * (w + gap) + indent, y, w - indent, [p], {
              order: Math.min(8, depth(node) + c + 1),
            });
            y += h;
          }
        });
      });
    }
    return null;
  }

  /** Splits lines into columns, keeping each main branch whole when it fits in one. */
  private breakColumns<L extends { h: number }>(
    lines: L[],
    startsBranch: (line: L) => boolean,
    available: number,
  ): L[][] {
    const branches: L[][] = [];
    for (const line of lines) {
      if (startsBranch(line) || !branches.length) branches.push([]);
      branches[branches.length - 1].push(line);
    }
    const columns: L[][] = [[]];
    let y = 0;
    const next = () => {
      columns.push([]);
      y = 0;
    };
    for (const branch of branches) {
      const height = sum(branch.map((l) => l.h));
      if (y && y + height > available && height <= available) next();
      for (const line of branch) {
        if (y && y + line.h > available) next();
        columns[columns.length - 1].push(line);
        y += line.h;
      }
    }
    return columns;
  }
}

export const tree: CalculationBlock = {
  about: 'A hierarchy with any number of levels and children, in the design that fits best',
  reads: ['nodes'],
  adapts: true,
  measure(input, ctx, width) {
    const items = input.props.nodes as TreeItem[];
    const report = (path: string, message: string) => {
      ctx.problems.push({ target: ctx.pen.address(input.pathOf(path)), message });
      return null;
    };
    const built = buildTree(items);
    if ('message' in built) return report(built.path, built.message);
    const block = new TreeDesigner(built.roots, built.nodes, input, ctx, width).design();
    return (
      block ??
      report(
        'nodes',
        `has ${items.length} boxes, which do not fit in a legible size even as a list. Split it by branch into more slides`,
      )
    );
  },
};
