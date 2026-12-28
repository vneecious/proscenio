/** Turns SVG into pictures. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg, type ResvgRenderOptions } from '@resvg/resvg-js';
import type { Brand } from '@proscenio/engine';

/** `width` is of the picture. The fonts of the brand go in only for a drawing with text. */
export const drawSvg = (svg: string, width: number, brand: Pick<Brand, 'officeFonts'>): Uint8Array =>
  readSvg(svg, brand, { mode: 'width', value: Math.round(width) }, (drawing) => drawing.render().asPng());

const TEXTS = /<text\b[^]*?<\/text>/g;
/** In pixels of the drawing. The box of a text has a little more than its letters. */
const TOLERANCE = 3;

/** If a text goes over the edge of the drawing, where it would be cut. An SVG does not break lines. */
export function cutsText(svg: string, brand: Pick<Brand, 'officeFonts'>): boolean {
  if (!svg.includes('<text')) return false;
  const [left = 0, top = 0, width = 0, height = 0] = (/\sviewBox=["']([^"']*)/.exec(svg)?.[1] ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const edgesOf = (drawing: string) =>
    readSvg(drawing, brand, { mode: 'original' }, (read) => {
      const box = read.getBBox();
      if (!box) return [0, 0, 0, 0];
      const { x, y, width: w, height: h } = box;
      return [left - x, top - y, x + w - left - width, y + h - top - height];
    });
  // A shape may leave the drawing on purpose, so only what the texts add counts.
  const shapes = edgesOf(svg.replace(TEXTS, ''));
  return edgesOf(svg).some((over, i) => over > Math.max(0, shapes[i]) + TOLERANCE);
}

function readSvg<Result>(
  svg: string,
  { officeFonts }: Pick<Brand, 'officeFonts'>,
  fitTo: ResvgRenderOptions['fitTo'],
  use: (drawing: Resvg) => Result,
): Result {
  const hasText = svg.includes('<text');
  // The library only takes fonts from files.
  const folder = hasText && officeFonts.length ? mkdtempSync(join(tmpdir(), 'proscenio-fonts-')) : undefined;
  try {
    const fontFiles = folder
      ? officeFonts.map(({ data }, i) => {
          const file = join(folder, `${i}.ttf`);
          writeFileSync(file, data);
          return file;
        })
      : [];
    const font = { loadSystemFonts: hasText, defaultFontFamily: 'Arial', fontFiles };
    return use(new Resvg(svg, { fitTo, font }));
  } finally {
    if (folder) rmSync(folder, { recursive: true });
  }
}
