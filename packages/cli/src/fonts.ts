/** Measures the fonts of a brand in the browser, so that the engine knows what fits without opening one. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  createBrand,
  MEASURED_CHARACTERS,
  type BrandAssets,
  type BrandData,
  type MeasuredFonts,
  type Platform,
} from '@proscenio/engine';

const noAssets: BrandAssets = { text: () => '<svg viewBox="0 0 1 1"/>', base64: () => '' };

export async function measureFonts(
  data: BrandData,
  folder: string,
  platform: Platform,
): Promise<MeasuredFonts> {
  // The files for PowerPoint are read when the brand is created, not here.
  const { fonts } = createBrand({ ...data, fonts: { ...data.fonts, officeFiles: undefined } }, noAssets);
  const faces = await Promise.all(
    fonts.files.map(async ({ family, weight, file, range }) => {
      const source = (await readFile(join(folder, file))).toString('base64');
      return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${source})${range ? `;unicode-range:${range}` : ''}}`;
    }),
  );
  const families = { screen: fonts.family, ...(fonts.heading ? { heading: fonts.heading } : {}) };
  const page = `<!DOCTYPE html><meta charset="utf-8"><style>${faces.join('')}</style><body><script>
    (async () => {
      const characters = ${JSON.stringify(MEASURED_CHARACTERS).replace(/</g, '\\u003c')};
      const context = document.createElement('canvas').getContext('2d');
      const result = {};
      for (const [role, family] of Object.entries(${JSON.stringify(families)})) {
        result[role] = {};
        for (const weight of [400, 500, 600, 700]) {
          const font = weight + ' 1000px "' + family + '", Arial';
          await document.fonts.load(font, characters.join(''));
          context.font = font;
          result[role][weight] = Object.fromEntries(characters.map((c) => [c, Math.round(context.measureText(c).width)]));
        }
      }
      document.body.dataset.result = JSON.stringify(result);
    })();
  </script>`;
  return (await platform.evaluate(page)) as MeasuredFonts;
}
