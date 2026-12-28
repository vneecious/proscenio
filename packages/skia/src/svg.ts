/** Turns SVG into pictures. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { Brand } from '@proscenio/engine';

/** `width` is of the picture. The fonts of the brand go in only for a drawing with text. */
export function drawSvg(svg: string, width: number, { officeFonts }: Pick<Brand, 'officeFonts'>): Uint8Array {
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
    return new Resvg(svg, { fitTo: { mode: 'width', value: Math.round(width) }, font }).render().asPng();
  } finally {
    if (folder) rmSync(folder, { recursive: true });
  }
}
