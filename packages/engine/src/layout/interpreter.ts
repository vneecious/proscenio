/**
 * Interprets the body of a card. Every node is first measured, which returns a Block, and drawn only after its parent
 * decided how much room each block gets. Nothing here knows a specific slide, component or company.
 */
import { blocks } from '../blocks/index.js';
import type {
  BoxNode,
  Children,
  Connector,
  DotNode,
  DrawNode,
  FirstFitNode,
  GridNode,
  LayersNode,
  LineNode,
  Node,
  ParagraphSpec,
  RowNode,
  StackNode,
  TextNode,
  UseNode,
} from '../cards/card.js';
import { evaluate, itemKey, resolve, test, type Scope } from '../cards/expression.js';
import { labelsFor } from '../text/locale.js';
import type { Paragraph } from '../text/measure.js';
import { drawBox, resolveBox } from './box.js';
import {
  colorOf,
  emptyBlock,
  fixedBlock,
  sizeOf,
  type Block,
  type LayoutContext,
  type OptionValues,
} from './context.js';
import { NO_PAD } from './pen.js';
import type { Insets, Motion } from './scene.js';

/** A measured stack also tells the height of each part, so that a row can align them across columns. */
interface MeasuredBlock extends Block {
  parts?: number[];
}
interface Child {
  node: Node;
  scope: Scope;
}
interface Attempt<T> {
  result: T;
  problems: LayoutContext['problems'];
}

const insetsOf = (pad: number | number[] | undefined): Insets =>
  pad === undefined ? NO_PAD : typeof pad === 'number' ? [pad, pad, pad, pad] : (pad as Insets);

/** Measures a node. Returns null when its condition is false or the component it uses received no data. */
export function measure(node: Node, scope: Scope, ctx: LayoutContext, width: number): MeasuredBlock | null {
  if (node.if !== undefined && !test(node.if, scope)) return null;
  const [top, right, bottom, left] = insetsOf(node.pad);
  const inner = { ...ctx, available: ctx.available - top - bottom };
  const block = measureByType(node, scope, inner, width - left - right);
  if (!block) return null;
  const grow = node.grow ?? 0;
  return {
    parts: block.parts,
    height: block.height + top + bottom,
    maxHeight: Math.max(block.maxHeight, block.height + grow) + top + bottom,
    draw: (x, y, w, h) => block.draw(x + left, y + top, w - left - right, h - top - bottom),
  };
}

function measureByType(node: Node, scope: Scope, ctx: LayoutContext, width: number): MeasuredBlock | null {
  switch (node.type) {
    case 'text':
      return measureText(node, scope, ctx, width);
    case 'box':
      return measureBoxed(node, scope, ctx, width);
    case 'stack':
      return measureStack(node, scope, ctx, width);
    case 'row':
      return measureRow(node, scope, ctx, width);
    case 'grid':
      return measureGrid(node, scope, ctx, width);
    case 'layers':
      return measureLayers(node, scope, ctx, width);
    case 'firstFit':
      return measureFirstFit(node, scope, ctx, width);
    case 'line':
      return measureLine(node, scope, ctx);
    case 'dot':
      return measureDot(node, scope, ctx);
    case 'use':
      return measureUse(node, scope, ctx, width);
    case 'draw':
      return measureDraw(node, scope, ctx, width);
  }
}

/* ---------------------------------------------------------------- text --------------------------------------------- */

/** Text of a literal. An object here is a card that points at a group instead of one of its fields. */
function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  throw new Error('expected text and found a group of values');
}

/** Largest size, up to `fit`, at which every value of a list fits the width in a single line. */
function fittedSize(spec: Record<string, unknown>, scope: Scope, ctx: LayoutContext, width: number): number {
  const list = evaluate(spec.of as string, scope) as Record<string, unknown>[];
  const widest = Math.max(
    ...list.map((item) => ctx.text.width(String(item[spec.key as string]), 100, 600, 'heading')),
  );
  return Math.floor(Math.min(Number(evaluate(spec.fit as number, scope)), ((width * 100) / widest) * 0.965));
}

function paragraphsOf(specs: ParagraphSpec[], scope: Scope, ctx: LayoutContext, width: number) {
  const paragraphs: Paragraph[] = [];
  let path: string | undefined;
  for (const spec of specs) {
    if (spec.if !== undefined && !test(spec.if, scope)) continue;
    const scopes = spec.each
      ? expand({ each: spec.each, node: { type: 'line' } }, scope).map((c) => c.scope)
      : [scope];
    for (const own of scopes) {
      const bound = resolve(spec.text, own);
      if (bound.value === undefined || bound.value === '') continue;
      path ??= bound.path;
      const size = evaluate(spec.size, own);
      const isFit = typeof size === 'object' && size !== null;
      paragraphs.push({
        text: textOf(bound.value),
        size: isFit
          ? fittedSize(size as Record<string, unknown>, own, ctx, width)
          : sizeOf(size as string | number | undefined, ctx.sizes),
        color: colorOf(textOf(evaluate(spec.color, own) ?? 'text'), ctx),
        weight: spec.weight,
        lineHeight: spec.lineHeight,
        gap: spec.gap,
        font: spec.font,
        bullet: spec.bullet,
        center: spec.center,
      });
    }
  }
  return { paragraphs, path };
}

function measureText(node: TextNode, scope: Scope, ctx: LayoutContext, width: number): Block | null {
  const box = node.box && resolveBox(node.box, scope, ctx);
  const pad = insetsOf(node.box?.pad);
  const usable = width - pad[1] - pad[3];
  const inner = box ? { ...ctx, surface: box.surface } : ctx;
  const { paragraphs, path } = paragraphsOf(node.paragraphs, scope, inner, usable);
  if (!paragraphs.length && !box) return null;
  const target = node.target ? resolve(node.target, scope).path : path;
  const { valign, role, countUp } = node;
  const { motion, boxId: id } = ctx;
  for (const p of paragraphs) {
    const word = ctx.text.wordTooWide(p, usable);
    if (word)
      ctx.problems.push({
        target: ctx.pen.address(target ?? ''),
        message: `has the word "${word}", which is wider than its box`,
      });
  }
  const content = Math.ceil(ctx.text.height(paragraphs, usable) + pad[0] + pad[2]);
  const height = Math.max(content, box?.minHeight ?? 0);
  return fixedBlock(height, (x, y, w, h) => {
    if (box) drawBox(box, { x, y, w, h }, { path: target, paragraphs, pad, valign, motion, id }, ctx);
    else
      ctx.pen.text(target, x, y, w, paragraphs, { ...motion, h: valign ? h : height, valign, role, countUp });
  });
}

function measureBoxed(node: BoxNode, scope: Scope, ctx: LayoutContext, width: number): Block {
  const box = resolveBox(node.box, scope, ctx);
  const [top, right, bottom, left] = insetsOf(node.box.pad);
  const { motion, boxId: id } = ctx;
  const inner = { ...ctx, surface: box.surface, boxId: undefined, available: ctx.available - top - bottom };
  const child = measure(node.child, scope, inner, width - left - right) ?? emptyBlock();
  const path = node.target && resolve(node.target, scope).path;
  return {
    height: Math.max(child.height + top + bottom, box.minHeight),
    maxHeight: Math.max(child.maxHeight + top + bottom, box.minHeight),
    draw: (x, y, w, h) => {
      drawBox(box, { x, y, w, h }, { path, motion, id }, ctx);
      child.draw(x + left, y + top, w - left - right, h - top - bottom);
    },
  };
}

function measureLine(node: LineNode, scope: Scope, ctx: LayoutContext): Block {
  const weight = Number(evaluate(node.weight, scope) ?? 1);
  const color = colorOf(textOf(evaluate(node.color, scope) ?? 'border'), ctx);
  return fixedBlock(weight, (x, y, w) => ctx.pen.line(x, y, x + w, y, { ...ctx.motion, color, weight }));
}

function measureDot({ size, highlight }: DotNode, scope: Scope, ctx: LayoutContext): Block {
  const on = test(highlight, scope);
  const { theme, motion, pen } = ctx;
  const looks = { fill: on ? theme.accent : theme.background[1], border: on ? theme.accent : theme.neutral };
  return fixedBlock(
    size,
    (x, y) => void pen.text(undefined, x, y, size, [], { ...motion, ...looks, h: size, radius: size / 2 }),
  );
}

/* ------------------------------------------------------------ arrangements ----------------------------------------- */

/** Turns children into a list, one per item when they repeat, leaving out the ones whose condition is false. */
function expand(children: Children, scope: Scope): Child[] {
  if (Array.isArray(children)) return children.map((node) => ({ node, scope }));
  const { value, path } = resolve(children.each, scope);
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  return items.map((item, index) => ({
    node: children.node,
    scope: {
      ...scope,
      item: { value: item, path: path === undefined ? undefined : `${path}.${itemKey(item, index)}` },
      index: { value: index },
      number: { value: index + 1 },
      count: { value: items.length },
      first: { value: index === 0 },
      last: { value: index === items.length - 1 },
    },
  }));
}
const isShown = ({ node, scope }: Child) => node.if === undefined || test(node.if, scope);

interface Links {
  ids: string[];
  kind: Connector;
  motions: Motion[];
}

/** Animation and connection ids of each child. */
function linkChildren(
  node: StackNode | RowNode | GridNode,
  scope: Scope,
  count: number,
  ctx: LayoutContext,
): Links {
  const kind = (evaluate(node.connect, scope) as Connector | undefined) ?? 'none';
  const connected = kind === 'arrow' || kind === 'line';
  const { order = 0, step } = ctx.motion;
  const fromBottom = node.type === 'stack' && node.fromBottom;
  const motionOf = (i: number): Motion => {
    if (step !== undefined) return { step };
    if (node.reveal && i > 0) return { step: i - 1 };
    return { order: order + (fromBottom ? count - 1 - i : i) };
  };
  return {
    kind,
    ids: Array.from({ length: count }, () => (connected ? ctx.pen.newId() : '')),
    motions: Array.from({ length: count }, (_, i) => motionOf(i)),
  };
}

function drawConnection({ ids, kind, motions }: Links, i: number, ctx: LayoutContext, drop?: number): void {
  if (!ids[i] || i === 0) return;
  const { step, order } = motions[i];
  ctx.pen.add({
    kind: 'connection',
    from: ids[i - 1],
    to: ids[i],
    color: colorOf('neutral', ctx),
    weight: 2.5,
    arrow: kind === 'arrow',
    drop,
    step,
    order,
  });
}

/** Nodes whose design depends on the height they get, measured after everything else around them. */
function adapts(node: Node, ctx: LayoutContext): boolean {
  if (node.type === 'grid' || node.type === 'firstFit') return true;
  if (node.type === 'draw') return blocks[node.block].adapts ?? false;
  if (node.type === 'use') {
    const card = ctx.registry.findComponent(node.card);
    return !card || adapts(card.body, ctx);
  }
  if (node.type === 'box') return adapts(node.child, ctx);
  if (!('children' in node)) return false;
  return Array.isArray(node.children)
    ? node.children.some((child) => adapts(child, ctx))
    : adapts(node.children.node, ctx);
}

function measureStack(
  node: StackNode,
  scope: Scope,
  ctx: LayoutContext,
  width: number,
  partHeights: number[] = [],
): MeasuredBlock | null {
  const children = expand(node.children, scope);
  const gap = Number(evaluate(node.gap, scope) ?? 0);
  const links = linkChildren(node, scope, children.length, ctx);
  const shown = children.map(isShown);
  const measured: (Block | null)[] = children.map(() => null);
  const offsets = children.map(() => 0);
  const measureAt = (i: number, available: number) => {
    const child = children[i];
    measured[i] = measure(
      child.node,
      child.scope,
      { ...ctx, available, motion: links.motions[i], boxId: links.ids[i] || undefined },
      width,
    );
  };
  const order = [...children.keys()].filter((i) => shown[i]);
  const gaps = gap * Math.max(0, order.length - 1);
  let used = gaps;
  for (const pass of [false, true]) {
    for (const i of order) {
      if (adapts(children[i].node, ctx) !== pass) continue;
      measureAt(i, ctx.available - used);
      used += measured[i]?.height ?? 0;
    }
  }
  let isFirst = true;
  for (const i of order) {
    if (!measured[i]) continue;
    if (!isFirst) offsets[i] = gap + Number(evaluate(children[i].node.before, children[i].scope) ?? 0);
    isFirst = false;
  }
  if (isFirst && !partHeights.length) return null;

  const parts = children.map((_, i) => offsets[i] + (measured[i]?.height ?? 0));
  const slots = parts.map((h, i) => (i < parts.length - 1 ? Math.max(h, partHeights[i] ?? 0) : h));
  const height = Math.ceil(slots.reduce((a, b) => a + b, 0));
  const room = measured.map((block) => (block ? block.maxHeight - block.height : 0));
  const totalRoom = room.reduce((a, b) => a + b, 0);
  const valign = evaluate(node.valign, scope);
  return {
    parts,
    height,
    maxHeight: height + totalRoom,
    draw: (x, y0, w, h) => {
      const extra = Math.max(0, h - height);
      const share = totalRoom ? Math.min(1, extra / totalRoom) : 0;
      const left = extra - share * totalRoom;
      let y = y0 + (valign === 'middle' ? left / 2 : valign === 'bottom' ? left : 0);
      measured.forEach((block, i) => {
        if (block) {
          drawConnection(links, i, ctx, offsets[i] / 2);
          block.draw(x, y + offsets[i], w, block.height + share * room[i]);
        }
        y += slots[i] + share * room[i];
      });
    },
  };
}

/** Pixels for each child of a row: fixed widths first, then shares of what is left. */
function rowWidths(children: Child[], width: number, gap: number): number[] {
  const wanted = children.map(({ node, scope }) => {
    const value = evaluate(node.width, scope);
    if (typeof value === 'number') return { px: value, fr: 0 };
    const fr =
      typeof value === 'object' && value !== null ? evaluate((value as { fr?: number }).fr, scope) : 1;
    return { px: 0, fr: typeof fr === 'number' ? fr : 1 };
  });
  const free = width - gap * (children.length - 1) - wanted.reduce((a, b) => a + b.px, 0);
  const shares = wanted.reduce((a, b) => a + b.fr, 0);
  return shares ? wanted.map(({ px, fr }) => px || (free * fr) / shares) : wanted.map(({ px }) => px);
}

function measureCells(
  children: Child[],
  widths: number[],
  links: Links,
  ctx: LayoutContext,
  alignParts = false,
): (Block | null)[] {
  const contextOf = (i: number) => ({ ...ctx, motion: links.motions[i], boxId: links.ids[i] || undefined });
  const cells = children.map(({ node, scope }, i) => measure(node, scope, contextOf(i), widths[i]));
  if (!alignParts) return cells;
  const count = Math.max(...cells.map((cell) => cell?.parts?.length ?? 0));
  const heights = Array.from({ length: count }, (_, p) =>
    Math.max(...cells.map((cell) => cell?.parts?.[p] ?? 0)),
  );
  return children.map(({ node, scope }, i) =>
    node.type === 'stack' ? measureStack(node, scope, contextOf(i), widths[i], heights) : cells[i],
  );
}

const cumulative = (widths: number[], gap: number) =>
  widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b + gap, 0));

function measureRow(node: RowNode, scope: Scope, ctx: LayoutContext, width: number): Block | null {
  const candidates = expand(node.children, scope).filter(isShown);
  // A component without data takes no room, so the others share the whole width.
  const children = candidates.filter((c) => c.node.type !== 'use' || c.node.with === undefined || hasData(c));
  if (!children.length) return null;
  const gap = Number(evaluate(node.gap, scope) ?? 0);
  const widths = rowWidths(children, width, gap);
  const links = linkChildren(node, scope, children.length, ctx);
  const cells = measureCells(children, widths, links, ctx, node.alignParts);
  // Something with a fixed width that drew nothing, such as the logo of a brand without one, gives its room back.
  const kept = children.filter(
    (c, i) => cells[i] !== null || typeof evaluate(c.node.width, c.scope) !== 'number',
  );
  if (kept.length < children.length && Array.isArray(node.children))
    return measureRow({ ...node, children: kept.map((c) => c.node) }, scope, ctx, width);
  const height = Math.max(0, ...cells.map((cell) => cell?.height ?? 0));
  const reverse = test(node.reverse, scope);
  const divider = test(node.divider, scope);
  const offsets = cumulative(widths, gap);
  return {
    height,
    maxHeight: Math.max(height, ...cells.map((cell) => cell?.maxHeight ?? 0)),
    draw: (x, y, w, h) =>
      cells.forEach((cell, i) => {
        const left = reverse ? x + w - offsets[i] - widths[i] : x + offsets[i];
        drawConnection(links, i, ctx);
        if (divider && i > 0)
          ctx.pen.line(left - gap / 2, y, left - gap / 2, y + h, {
            ...links.motions[i],
            color: colorOf('border', ctx),
            weight: 1,
          });
        cell?.draw(left, y, widths[i], h);
      }),
  };
}
const hasData = ({ node, scope }: Child) => node.type === 'use' && !isMissing(node, scope);

function measureGrid(node: GridNode, scope: Scope, ctx: LayoutContext, width: number): Block | null {
  const children = expand(node.children, scope).filter(isShown);
  const count = children.length;
  if (!count) return null;
  const gap = Number(evaluate(node.gap, scope) ?? 0);
  const links = linkChildren(node, scope, count, ctx);
  const most = Math.max(
    1,
    Math.min(node.maxColumns ?? Infinity, Math.floor((width + gap) / (node.minWidth + gap))),
  );

  const arrange = (columns: number, attempt: LayoutContext): Block => {
    const cellWidth = (width - gap * (columns - 1)) / columns;
    const rows = Array.from({ length: Math.ceil(count / columns) }, (_, r) => {
      const [from, to] = [r * columns, Math.min(count, (r + 1) * columns)];
      const own = { ...links, ids: links.ids.slice(from, to), motions: links.motions.slice(from, to) };
      return measureCells(
        children.slice(from, to),
        Array.from({ length: to - from }, () => cellWidth),
        own,
        attempt,
        node.alignParts,
      );
    });
    const rowHeight = (row: (Block | null)[], key: 'height' | 'maxHeight') =>
      Math.max(...row.map((cell) => cell?.[key] ?? 0));
    // Rows share the tallest height, so that a grid of boxes looks like a grid.
    const cellHeight = Math.max(...rows.map((row) => rowHeight(row, 'height')));
    const gaps = gap * (rows.length - 1);
    return {
      height: cellHeight * rows.length + gaps,
      maxHeight: Math.max(cellHeight, ...rows.map((row) => rowHeight(row, 'maxHeight'))) * rows.length + gaps,
      draw: (x, y, _, h) => {
        const drawn = (h - gaps) / rows.length;
        rows.flat().forEach((cell, i) => {
          const [column, row] = [i % columns, Math.floor(i / columns)];
          drawConnection(links, i, ctx, column === 0 ? gap / 2 : undefined);
          cell?.draw(x + column * (cellWidth + gap), y + row * (drawn + gap), cellWidth, drawn);
        });
      },
    };
  };
  // One row first, then two, and so on, always as balanced as possible.
  const options = Array.from({ length: count }, (_, r) => Math.ceil(count / (r + 1))).filter(
    (columns, i, all) => columns <= most && all.indexOf(columns) === i,
  );
  return firstThatFits(
    options.map((columns) => (attempt) => arrange(columns, attempt)),
    ctx,
  );
}

function measureLayers(node: LayersNode, scope: Scope, ctx: LayoutContext, width: number): Block | null {
  const layers = node.children
    .map((child) => measure(child, scope, ctx, width))
    .filter((block) => block !== null);
  if (!layers.length) return null;
  return {
    height: Math.max(...layers.map((layer) => layer.height)),
    maxHeight: Math.max(...layers.map((layer) => layer.maxHeight)),
    draw: (...rect) => layers.forEach((layer) => layer.draw(...rect)),
  };
}

const measureFirstFit = (node: FirstFitNode, scope: Scope, ctx: LayoutContext, width: number): Block | null =>
  firstThatFits(
    node.children.map((child) => (attempt) => measure(child, scope, attempt, width)),
    ctx,
  );

/** Keeps the first design that fits without problems. When none does, keeps the one that came closest. */
export function firstThatFits<T extends Block | null>(
  designs: ((attempt: LayoutContext) => T)[],
  ctx: LayoutContext,
): T | null {
  let closest: Attempt<T> | null = null;
  for (const design of designs) {
    const problems: LayoutContext['problems'] = [];
    const result = design({ ...ctx, problems });
    if (!problems.length && (!result || result.height <= ctx.available + 1)) return result;
    if (!closest || excessOf(result, problems, ctx) < excessOf(closest.result, closest.problems, ctx))
      closest = { result, problems };
  }
  if (closest) ctx.problems.push(...closest.problems);
  return closest?.result ?? null;
}
/** Text that does not fit weighs more than a tall slide, because it cannot be fixed by splitting it. */
const excessOf = (
  block: Block | null,
  problems: LayoutContext['problems'],
  { available }: LayoutContext,
): number => problems.length * 1000 + Math.max(0, (block?.height ?? 0) - available);

/* ---------------------------------------------------------- components and blocks ---------------------------------- */

/** The component a node points at, and its data. */
function componentOf(node: UseNode, scope: Scope): { id: string; own?: OptionValues } {
  if (!node.card.startsWith('$')) return { id: node.card, own: ownStyle(node, scope) };
  const data = evaluate(node.card, scope) as { card: string; style?: OptionValues };
  return { id: data.card, own: data.style };
}
function ownStyle(node: UseNode, scope: Scope): OptionValues | undefined {
  const data = typeof node.with === 'string' ? evaluate(node.with, scope) : undefined;
  return (data as { style?: OptionValues } | undefined)?.style;
}
const isMissing = (node: UseNode, scope: Scope) =>
  typeof node.with === 'string' && evaluate(node.with, scope) === undefined;

function propsOf(node: UseNode, names: string[], scope: Scope): Scope {
  const source = node.card.startsWith('$') ? node.card : node.with;
  const each =
    typeof source === 'string'
      ? (name: string) => `${source}.${name}`
      : (name: string) => (source as Record<string, string> | undefined)?.[name];
  return Object.fromEntries(names.map((name) => [name, resolve(node.set?.[name] ?? each(name), scope)]));
}

function measureUse(node: UseNode, scope: Scope, ctx: LayoutContext, width: number): MeasuredBlock | null {
  if (isMissing(node, scope)) return null;
  const { id, own } = componentOf(node, scope);
  const card = ctx.registry.findComponent(id);
  if (!card) throw new Error(`the component "${id}" does not exist`);
  return measure(
    card.body,
    componentScope(propsOf(node, Object.keys(card.props), scope), ctx.optionsOf(id, node.style, own), ctx),
    ctx,
    width,
  );
}

/** What a card sees: its own props and options, and nothing from the card around it. */
export const componentScope = (
  props: Scope,
  style: OptionValues,
  ctx: Pick<LayoutContext, 'language'>,
): Scope => ({
  ...props,
  style: { value: style },
  label: { value: labelsFor(ctx.language) },
});

function measureDraw(node: DrawNode, scope: Scope, ctx: LayoutContext, width: number): Block | null {
  const settings = Object.fromEntries(
    Object.entries(node.settings ?? {}).map(([key, e]) => [key, evaluate(e, scope)]),
  );
  const props = Object.fromEntries(Object.entries(scope).map(([name, bound]) => [name, bound.value]));
  const pathOf = (path: string) => {
    const [root, ...rest] = path.split('.');
    return [scope[root]?.path ?? root, ...rest].join('.');
  };
  return blocks[node.block].measure(
    { props, pathOf, settings, style: (scope.style.value ?? {}) as OptionValues },
    ctx,
    width,
  );
}
