/** The artist that opens the HTML of the engine in a browser. */
import { PAGE } from '../layout/scene.js';
import type { Artist, Drawing, Platform } from '../platform.js';
import { embedPage } from './embed.js';
import { backgroundPage, logoPage, renderHtml } from './html.js';

export function browserArtist(platform: Platform): Artist {
  const still = (drawing: Drawing) => renderHtml({ ...drawing, mode: 'still' });
  return {
    embedFormats: ['svg', 'html'],
    findOverflow: async (drawing) => (await platform.evaluate(still(drawing))) as string[],
    drawPdf: (drawing) => platform.printPdf(still(drawing)),
    drawBackground: (background, theme, brand) =>
      platform.screenshot(backgroundPage(background, theme, brand), PAGE),
    drawLogo(version, { logo, assets }, width) {
      const height = Math.round(width / logo!.ratio);
      const page = logoPage(assets.text(logo![version]), width, height);
      return platform.screenshot(page, { width, height, transparent: true });
    },
    drawEmbed(embed, theme, brand) {
      const size = { width: Math.ceil(embed.w), height: Math.ceil(embed.h), transparent: true };
      return platform.screenshot(embedPage(embed, brand, theme), size);
    },
  };
}
