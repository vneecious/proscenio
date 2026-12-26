/** Everything a node or a calculation block needs while a slide is being laid out. */
import type { Brand, BrandSizes, Theme } from '../brand/brand.js';
import type { Expression } from '../cards/card.js';
import type { CardRegistry } from '../cards/registry.js';
import type { Problem } from '../errors.js';
import type { TextMeasurer } from '../text/measure.js';
import type { Pen } from './pen.js';
import type { Motion } from './scene.js';

/** Below this, nobody at the back of a room can read. */
export const MINIMUM_TEXT = 12;

/**
 * What the text sits on. Cards ask for "text" or "muted" and get a legible color for the surface, so no card has to
 * know about backgrounds.
 */
export type Surface = 'page' | 'cover' | 'accentPage' | 'accent' | 'emphasis';

export type OptionValues = Record<string, string | boolean>;

export interface LayoutContext {
  brand: Brand;
  theme: Theme;
  sizes: BrandSizes;
  text: TextMeasurer;
  registry: CardRegistry;
  language: string;
  slideId: string;
  pen: Pen;
  /** Problems found so far. Attempts that may fail use their own list. */
  problems: Problem[];
  surface: Surface;
  /** Height available for what is being measured. */
  available: number;
  motion: Motion;
  /** Id the next box must take, when a connection refers to it. */
  boxId?: string;
  /** Size in pixels of an image file. */
  imageSize(file: string): { width: number; height: number };
  /**
   * Options of a card. From weakest to strongest: its defaults, what the composition fixed (`preset`), the template,
   * the deck, the slide, and what this one instance asked for (`own`).
   */
  optionsOf(cardId: string, preset?: OptionValues, own?: OptionValues): OptionValues;
}

/** Maximum height of a block that takes all the room it gets, such as a chart. Finite, because heights are shared out. */
export const UNBOUNDED = 100_000;

/** A measured piece of a slide, ready to be drawn in any rectangle at least as tall as `height`. */
export interface Block {
  height: number;
  /** Tallest it can get while still looking right. */
  maxHeight: number;
  draw(x: number, y: number, width: number, height: number): void;
}

export const fixedBlock = (height: number, draw: Block['draw']): Block => ({
  height,
  maxHeight: height,
  draw,
});
export const emptyBlock = (): Block => fixedBlock(0, () => undefined);

export function colorOf(name: string, { theme, surface }: Pick<LayoutContext, 'theme' | 'surface'>): string {
  if (['text', 'muted', 'accentText', 'border', 'neutral'].includes(name)) {
    if (surface === 'accentPage') return theme.onAccentPage;
    if (surface === 'accent') return theme.onAccent;
  }
  if (surface === 'cover' && name === 'text') return theme.coverText;
  if (surface === 'cover' && (name === 'muted' || name === 'accentText')) return theme.coverMuted;
  if (surface === 'emphasis' && name === 'text') return theme.accentText;
  const value = theme[name as keyof Omit<Theme, 'onCover'>];
  if (Array.isArray(value)) return value[1];
  return value ?? name;
}

/** Sizes are a number or a brand size with an optional adjustment, such as "body+6". */
export function sizeOf(size: Expression | undefined, sizes: BrandSizes): number {
  if (typeof size === 'number') return size;
  const match = /^(title|body|small|cover|section)([+-]\d+)?$/.exec(typeof size === 'string' ? size : 'body');
  if (!match) throw new Error(`unknown text size ${JSON.stringify(size)}`);
  return sizes[match[1] as 'body'] + Number(match[2] ?? 0);
}
