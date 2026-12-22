/**
 * The card format. A card is a declarative file that describes one piece of a presentation:
 *
 * - a **component** is a reusable part, such as a table, a chart or a tree, with its own props, options and rules;
 * - a **slide** is a composition of components, plus the props it receives;
 * - a **frame** says where header, body and footer go on a page. It is the equivalent of a slide master.
 *
 * Cards carry no code and nothing about any company. See docs/cards.md.
 */
import { z } from 'zod';
import { fieldsSchema, optionsSchema, type Fields, type Options } from './fields.js';

/** Version of the format itself. A breaking change in this file increments it. */
export const CARD_FORMAT = 1;

/** A literal, a reference such as "$items", or a conditional. See expression.ts. */
export type Expression = z.infer<typeof expression>;
const expression = z.json();

export interface NodeBase {
  /** Draws the node only when true. */
  if?: Expression;
  /** Space around the node: one number, or [top, right, bottom, left]. */
  pad?: number | number[];
  /** Extra space above the node, ignored when it is the first one shown in a stack. */
  before?: Expression;
  /** How many extra pixels of height the node may take when the slide has room to spare. */
  grow?: number;
  /** Width inside a row: pixels, or a share of what is left, as { "fr": 2 }. */
  width?: Expression;
}

/** Either fixed children, or one child repeated for each item of a list. Inside it, use $item, $index and $number. */
export type Children = Node[] | { each: string; node: Node };

export type Connector = 'arrow' | 'line' | 'none' | 'chevron';

interface Arranged {
  children: Children;
  gap?: Expression;
  /** Connects each child to the next one. */
  connect?: Expression;
  /** Shows the children one click at a time, instead of all together. */
  reveal?: boolean;
}

export interface BoxStyle {
  /** filled, outline, bar or open. */
  shape?: Expression;
  /** brand, square, soft or round. */
  corners?: Expression;
  highlight?: Expression;
  chevron?: Expression;
  pad?: number | number[];
  /** Theme color that replaces the usual fill. */
  fill?: Expression;
  /** Opacity of the fill, from 0 to 1, to lay text over a picture. */
  opacity?: Expression;
  radius?: number;
  minHeight?: number;
}

export interface ParagraphSpec {
  text: Expression;
  /** Repeats the paragraph for each item of a list. Inside it, use $item. */
  each?: string;
  if?: Expression;
  /** A number, a brand size such as "body+6", or { "fit": 104, "of": "$items", "key": "value" }. */
  size?: Expression;
  weight?: number;
  color?: Expression;
  font?: 'heading';
  lineHeight?: number;
  gap?: number;
  bullet?: boolean;
  center?: boolean;
}

export interface StackNode extends NodeBase, Arranged {
  type: 'stack';
  valign?: Expression;
  /** Animates from the last child to the first, as if the base was built first. */
  fromBottom?: boolean;
}
export interface RowNode extends NodeBase, Arranged {
  type: 'row';
  /** Vertical rule between children. */
  divider?: Expression;
  /** Keeps the same part of every child at the same height, such as titles of different lengths. */
  alignParts?: boolean;
  /** Draws from right to left. */
  reverse?: Expression;
}
export interface GridNode extends NodeBase, Arranged {
  type: 'grid';
  /** The narrowest a cell may be. The grid breaks into more rows before going below it. */
  minWidth: number;
  maxColumns?: number;
  alignParts?: boolean;
}
export interface LayersNode extends NodeBase {
  type: 'layers';
  children: Node[];
}
export interface FirstFitNode extends NodeBase {
  type: 'firstFit';
  children: Node[];
}
export interface TextNode extends NodeBase {
  type: 'text';
  paragraphs: ParagraphSpec[];
  box?: BoxStyle;
  valign?: 'top' | 'middle' | 'bottom';
  /** Address a person points at to ask for a change. By default, the prop the text came from. */
  target?: string;
  role?: 'title';
  /** Animates the number from zero. */
  countUp?: boolean;
}
export interface BoxNode extends NodeBase {
  type: 'box';
  box: BoxStyle;
  child: Node;
  target?: string;
}
export interface LineNode extends NodeBase {
  type: 'line';
  color?: Expression;
  weight?: Expression;
}
export interface DotNode extends NodeBase {
  type: 'dot';
  size: number;
  highlight?: Expression;
}
export interface UseNode extends NodeBase {
  type: 'use';
  /** Id of a component, or a reference to data that names it in "card". */
  card: string;
  /** Props of the component: a reference to a whole object, or one expression per prop. */
  with?: Expression;
  /** Props fixed by this composition, on top of the data, such as { "stacked": true }. */
  set?: Record<string, Expression>;
  /** Options fixed by this composition. Templates and people can still change them. */
  style?: Record<string, string | boolean>;
}
export interface DrawNode extends NodeBase {
  type: 'draw';
  /** One of the engine's calculation blocks, such as "tree". */
  block: string;
  settings?: Record<string, Expression>;
}
export type Node =
  | StackNode
  | RowNode
  | GridNode
  | LayersNode
  | FirstFitNode
  | TextNode
  | BoxNode
  | LineNode
  | DotNode
  | UseNode
  | DrawNode;

const reference = z
  .string()
  .regex(/^\$[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)*$/, 'use a reference such as "$items"');
const insets = z.union([z.number(), z.array(z.number()).length(4)]);
const common = {
  if: expression.optional(),
  pad: insets.optional(),
  before: expression.optional(),
  grow: z.number().min(0).optional(),
  width: expression.optional(),
};
const boxStyle: z.ZodType<BoxStyle> = z.strictObject({
  shape: expression.optional(),
  corners: expression.optional(),
  highlight: expression.optional(),
  chevron: expression.optional(),
  pad: insets.optional(),
  fill: expression.optional(),
  opacity: expression.optional(),
  radius: z.number().optional(),
  minHeight: z.number().optional(),
});
const paragraph: z.ZodType<ParagraphSpec> = z.strictObject({
  text: expression,
  each: reference.optional(),
  if: expression.optional(),
  size: expression.optional(),
  weight: z.number().optional(),
  color: expression.optional(),
  font: z.literal('heading').optional(),
  lineHeight: z.number().optional(),
  gap: z.number().optional(),
  bullet: z.boolean().optional(),
  center: z.boolean().optional(),
});

export const nodeSchema: z.ZodType<Node> = z.lazy(() => {
  const children = z.union([
    z.array(nodeSchema).min(1),
    z.strictObject({ each: reference, node: nodeSchema }),
  ]);
  const arranged = {
    children,
    gap: expression.optional(),
    connect: expression.optional(),
    reveal: z.boolean().optional(),
    ...common,
  };
  return z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('stack'),
      valign: expression.optional(),
      fromBottom: z.boolean().optional(),
      ...arranged,
    }),
    z.strictObject({
      type: z.literal('row'),
      divider: expression.optional(),
      alignParts: z.boolean().optional(),
      reverse: expression.optional(),
      ...arranged,
    }),
    z.strictObject({
      type: z.literal('grid'),
      minWidth: z.number().positive(),
      maxColumns: z.number().int().positive().optional(),
      alignParts: z.boolean().optional(),
      ...arranged,
    }),
    z.strictObject({ type: z.literal('layers'), children: z.array(nodeSchema).min(1), ...common }),
    z.strictObject({ type: z.literal('firstFit'), children: z.array(nodeSchema).min(1), ...common }),
    z.strictObject({
      type: z.literal('text'),
      paragraphs: z.array(paragraph).min(1),
      box: boxStyle.optional(),
      valign: z.enum(['top', 'middle', 'bottom']).optional(),
      target: reference.optional(),
      role: z.literal('title').optional(),
      countUp: z.boolean().optional(),
      ...common,
    }),
    z.strictObject({
      type: z.literal('box'),
      box: boxStyle,
      child: nodeSchema,
      target: reference.optional(),
      ...common,
    }),
    z.strictObject({
      type: z.literal('line'),
      color: expression.optional(),
      weight: expression.optional(),
      ...common,
    }),
    z.strictObject({
      type: z.literal('dot'),
      size: z.number().positive(),
      highlight: expression.optional(),
      ...common,
    }),
    z.strictObject({
      type: z.literal('use'),
      card: z.string(),
      with: expression.optional(),
      set: z.record(z.string(), expression).optional(),
      style: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
      ...common,
    }),
    z.strictObject({
      type: z.literal('draw'),
      block: z.string(),
      settings: z.record(z.string(), expression).optional(),
      ...common,
    }),
  ]);
});

const identity = {
  $schema: z.string().optional(),
  format: z.literal(CARD_FORMAT),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, 'use lowercase letters, numbers and hyphens'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'use semantic versioning, such as 1.0.0'),
  name: z.string().min(1),
  purpose: z.string().min(1).describe('When to choose this card'),
  avoid: z.string().optional().describe('When another card is a better choice, and which one'),
  rules: z.array(z.string()).optional().describe('How to write good content for it'),
};

export const outputsSchema = z.strictObject({
  html: z.string().min(1),
  pdf: z.string().min(1),
  pptx: z.string().min(1),
});

export const componentCardSchema = z.strictObject({
  kind: z.literal('component'),
  ...identity,
  props: fieldsSchema,
  options: optionsSchema.optional(),
  outputs: outputsSchema.describe('What the component becomes in each format'),
  body: nodeSchema,
  example: z.record(z.string(), z.json()),
});

export const slideCardSchema = z.strictObject({
  kind: z.literal('slide'),
  ...identity,
  props: fieldsSchema,
  options: optionsSchema.optional(),
  frame: z.string().optional().describe('Frame card. Without one, the body takes the whole page'),
  background: expression
    .optional()
    .describe('plain, accent, cover, section, closing, coverPlain, or an opening of the brand'),
  body: nodeSchema,
  example: z.record(z.string(), z.json()),
});

const box = z.strictObject({
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
});
export const frameCardSchema = z.strictObject({
  kind: z.literal('frame'),
  ...identity,
  options: optionsSchema.optional(),
  header: box
    .extend({ card: z.string(), props: z.array(z.string()) })
    .describe('Grows with the title and pushes the body down'),
  body: z
    .strictObject({ gapAbove: z.number(), bottom: z.number() })
    .describe('Starts under the header and ends at "bottom"'),
  footer: box.extend({ card: z.string(), props: z.array(z.string()) }),
});

export const cardSchema = z.discriminatedUnion('kind', [
  componentCardSchema,
  slideCardSchema,
  frameCardSchema,
]);

export type ComponentCard = Omit<z.infer<typeof componentCardSchema>, 'props' | 'options' | 'body'> & {
  props: Fields;
  options?: Options;
  body: Node;
};
export type SlideCard = Omit<z.infer<typeof slideCardSchema>, 'props' | 'options' | 'body'> & {
  props: Fields;
  options?: Options;
  body: Node;
};
export type FrameCard = z.infer<typeof frameCardSchema>;
export type Card = ComponentCard | SlideCard | FrameCard;
