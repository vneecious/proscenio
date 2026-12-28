/** The fonts of a brand, ready for the canvas. */
import { createHash } from 'node:crypto';
import { GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import { InputError, type Brand } from '@proscenio/engine';

/** Lists of families, as CSS writes them. */
export interface Families {
  body: string;
  heading: string;
  mono: string;
}

/** The canvas shares its fonts with the whole program, so each file goes in once, under the name of its content. */
const registered = new Set<string>();

function register(content: string): string {
  const name = `proscenio-${createHash('sha256').update(content).digest('hex').slice(0, 16)}`;
  if (!registered.has(name)) {
    if (!GlobalFonts.register(Buffer.from(content, 'base64'), name))
      throw new InputError('the brand has a font file that cannot be read');
    registered.add(name);
  }
  return name;
}

export function familiesOf({ name, fonts, assets }: Brand): Families {
  if (fonts.web)
    throw new InputError(
      `the brand "${name}" takes its fonts from the network. Put their files in the brand`,
    );
  const { family, heading = family, mono } = fonts;
  // Each file has some alphabets, so a character comes from the first one that has it.
  const listOf = (wanted: string, ...others: string[]) =>
    [
      ...fonts.files
        .filter((file) => file.family === wanted)
        .map(({ file }) => register(assets.base64(file))),
      wanted,
      ...others,
    ]
      .map((item) => `"${item}"`)
      .join(',');
  return {
    body: `${listOf(family, 'Arial')},sans-serif`,
    heading: `${listOf(heading, 'Arial')},sans-serif`,
    mono: `${listOf(mono, 'Consolas')},monospace`,
  };
}

export interface Typeface {
  family: string;
  size: number;
  weight: number;
  /** Extra space after each character, in pixels. */
  spacing?: number;
}

export function useTypeface(ctx: SKRSContext2D, { family, size, weight, spacing = 0 }: Typeface): void {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.letterSpacing = `${spacing}px`;
}

/** From the top of a line to the letters, as a browser places them. */
export function baselineOf(ctx: SKRSContext2D, typeface: Typeface, lineHeight: number): number {
  useTypeface(ctx, typeface);
  const { fontBoundingBoxAscent, fontBoundingBoxDescent } = ctx.measureText('x');
  const [ascent, descent] = [Math.round(fontBoundingBoxAscent), Math.round(fontBoundingBoxDescent)];
  return Math.floor((lineHeight - ascent - descent) / 2) + ascent;
}
