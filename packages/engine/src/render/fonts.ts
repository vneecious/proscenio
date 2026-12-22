import type { Brand } from '../brand/brand.js';

/** The font files of a brand, inside the CSS, so that a deck needs no network. */
export const fontFaces = ({ fonts, assets }: Brand): string =>
  fonts.files
    .map(({ family, weight, file, range }) => {
      const source = `url(data:font/woff2;base64,${assets.base64(file)}) format("woff2")`;
      return `@font-face{font-family:"${family}";font-weight:${weight};src:${source}${range ? `;unicode-range:${range}` : ''}}`;
    })
    .join('');
