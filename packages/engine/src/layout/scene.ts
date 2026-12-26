/**
 * A scene is a slide already laid out: a flat list of elements with positions in pixels, on a 1280 x 720 page.
 * HTML, PDF and PowerPoint all draw the same scene, so there is no version of a slide per format.
 */
import type { Theme } from '../brand/brand.js';
import type { NumberFormat } from '../text/locale.js';
import type { Paragraph } from '../text/measure.js';
import type { PathCommand } from './shapes.js';

export const PAGE = { width: 1280, height: 720 } as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Top, right, bottom, left. */
export type Insets = [number, number, number, number];

/** When an element shows up while presenting. The PDF and PowerPoint ignore it. */
export interface Motion {
  /** Order in the entrance animation of the slide. */
  order?: number;
  /** Shows up on the n-th click instead of with the slide. */
  step?: number;
}
interface Addressed {
  /** Address used to point at the element and ask for a change. */
  target?: string;
}

export interface TextElement extends Rect, Motion, Addressed {
  kind: 'text';
  /** Set when connections refer to the box. */
  id?: string;
  paragraphs: Paragraph[];
  pad: Insets;
  valign?: 'top' | 'middle' | 'bottom';
  fill?: string;
  /** Of the fill only, from 0 to 1. The text stays solid. */
  fillOpacity?: number;
  border?: string;
  borderWidth?: number;
  radius?: number;
  /** An ellipse instead of a rectangle. */
  ellipse?: boolean;
  chevron?: boolean;
  /** "draft" is the mark of a deck nobody approved. In HTML it is a class, so that an app can tell it from the content. */
  role?: 'title' | 'draft';
  countUp?: boolean;
  /** Enters growing from the left, like a bar. */
  wipe?: boolean;
}
export interface LineElement extends Motion {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  weight: number;
}
export type Side = 'top' | 'left' | 'bottom' | 'right';

/** The middle of a side, which is where connections touch a box. */
export function middleOf({ x, y, w, h }: Rect, side: Side): { x: number; y: number } {
  if (side === 'left' || side === 'right') return { x: side === 'left' ? x : x + w, y: y + h / 2 };
  return { x: x + w / 2, y: side === 'top' ? y : y + h };
}

/** A line between two boxes. PowerPoint keeps it glued when a box moves. */
export interface ConnectionElement extends Motion {
  kind: 'connection';
  from: string;
  to: string;
  color: string;
  weight: number;
  arrow?: boolean;
  /** A straight line between the middle of these two sides. */
  sides?: { from: Side; to: Side };
  /** Leaves from the bottom and enters at the top, turning this many pixels above the target. */
  drop?: number;
}
export interface TableElement extends Rect, Motion, Addressed {
  kind: 'table';
  columnWidths: number[];
  rowHeights: number[];
  /** Space at the left and at the right of the text of a cell. */
  cellPadding: number;
  /** The first row is the header. A row with one cell is a group title. */
  rows: Paragraph[][];
  highlight?: number;
  rules: 'lines' | 'zebra' | 'grid' | 'none';
  colors: { headerFill?: string; headerRule?: string; group: string; border: string; accent: string };
}
/** A free shape, such as an arc, a funnel stage or an icon. Text goes in an element of its own. */
export interface PathElement extends Rect, Motion, Addressed {
  kind: 'path';
  commands: readonly PathCommand[];
  fill?: string;
  fillOpacity?: number;
  /** Leaves a hole wherever the outline overlaps itself. PowerPoint always does. */
  evenOdd?: boolean;
  stroke?: string;
  strokeWidth?: number;
  /** Ends in an arrowhead. Only for a straight line. */
  arrow?: boolean;
  /** What the shape means, for people who cannot see it. Leave it out when a text nearby already says it. */
  alt?: string;
}
export type ChartType = 'bar' | 'column' | 'line' | 'area' | 'pie' | 'donut';
export type ChartStack = 'none' | 'stacked' | 'percent';
export interface ChartSeries {
  name: string;
  values: number[];
}
export interface ChartData {
  type: ChartType;
  /** How several series share a label: side by side, summed, or as parts of 100%. */
  stack: ChartStack;
  title: string;
  labels: string[];
  series: ChartSeries[];
  /** One color per label when there is a single series, one per series otherwise. */
  colors: string[];
  format: NumberFormat;
}
export interface ChartElement extends Rect, Motion, Addressed, ChartData {
  kind: 'chart';
  textColor: string;
  mutedColor: string;
  borderColor: string;
  backgroundColor: string;
  /** Opens in place when its label is clicked. Only in HTML. */
  details: { label: number; chart: ChartData }[];
}
export interface ImageElement extends Rect, Motion, Addressed {
  kind: 'image';
  file: string;
  alt: string;
  border?: string;
  /** Fills the area, cropping what is left over. */
  cover?: boolean;
  /** The point that must stay visible when cropping, from 0 to 1 on each axis. The center when omitted. */
  focus?: { x: number; y: number };
  /** Half of the side makes a circle. */
  radius?: number;
}
/** SVG or HTML somebody else wrote. Renderers must isolate it: see render/embed.ts. */
export interface EmbedElement extends Rect, Motion, Addressed {
  kind: 'embed';
  format: 'svg' | 'html';
  markup: string;
  alt: string;
  /** The size it was designed for, scaled to the size of the element. */
  designWidth: number;
  designHeight: number;
}
export interface LogoElement extends Rect {
  kind: 'logo';
}
/** A picture of the brand, by name. The page decides which version is legible, as with the logo. */
export interface MarkElement extends Rect {
  kind: 'mark';
  name: string;
}
export interface PageNumberElement extends Rect {
  kind: 'pageNumber';
  color: string;
}

export type SceneElement =
  | TextElement
  | LineElement
  | ConnectionElement
  | PathElement
  | TableElement
  | ChartElement
  | ImageElement
  | EmbedElement
  | LogoElement
  | MarkElement
  | PageNumberElement;

export type Background = 'plain' | 'accent' | 'cover' | 'section' | 'closing' | 'coverPlain';
/** A built-in background, or the name of an opening page of the brand. */
export type PageBackground = Background | (string & {});
export const BACKGROUNDS: readonly Background[] = [
  'plain',
  'accent',
  'cover',
  'section',
  'closing',
  'coverPlain',
];

export interface Scene {
  id: string;
  card: string;
  notes?: string;
  theme: Theme;
  background: PageBackground;
  elements: SceneElement[];
}
