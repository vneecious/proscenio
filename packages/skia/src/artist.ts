/** An artist that needs no browser. Skia is what draws the pages in Chrome too, here as a library. */
import { createCanvas, loadImage, PDFDocument, type SKRSContext2D } from '@napi-rs/canvas';
import { artOf, PAGE, type Artist } from '@proscenio/engine';
import { drawBackground, drawContained, drawEmbedded, drawScene, measureTexts, Studio } from './scene.js';
import { drawSvg } from './svg.js';
import { addTags, type Tag } from './tags.js';

/** Sharp on a projector without making files heavy. */
const SCALE = 1.5;
/** A PDF counts in points, of which there are 72 in an inch. A page has 96 pixels in one. */
const POINTS = 72 / 96;
/** A hair less, as in the PDF of Chrome, so that an edge between two pixels goes to the same one. */
const PAGE_SCALE = POINTS - 1e-7;
const JPEG_QUALITY = 92;

export const skiaArtist: Artist = {
  embedFormats: ['svg'],

  findOverflow({ scenes, brand }) {
    // The widths do not depend on the size of the canvas, so nothing is really painted.
    const ctx = createCanvas(1, 1).getContext('2d');
    const studio = new Studio(brand);
    for (const scene of scenes) measureTexts(ctx, studio, scene);
    return Promise.resolve([...studio.overflowing]);
  },

  async drawPdf({ deck, scenes, brand, files }) {
    const pdf = new PDFDocument({ title: deck.title, encodingQuality: JPEG_QUALITY });
    const studio = new Studio(brand, files);
    const tags: Tag[][] = [];
    for (const [i, scene] of scenes.entries()) {
      // The types of the library name another context, but it is the same one as in a canvas.
      const ctx = pdf.beginPage(PAGE.width * POINTS, PAGE.height * POINTS) as unknown as SKRSContext2D;
      ctx.scale(PAGE_SCALE, PAGE_SCALE);
      const own: Tag[] = [];
      await drawScene(ctx, studio, scene, i + 1, own);
      tags.push(own);
      pdf.endPage();
    }
    return addTags(pdf.close(), tags, deck.language ?? brand.language);
  },

  async drawBackground(background, theme, brand) {
    const art = artOf(background, brand);
    if (
      art?.type === 'image' &&
      art.x === 0 &&
      art.y === 0 &&
      art.w === PAGE.width &&
      art.h === PAGE.height
    ) {
      const file = Buffer.from(brand.assets.base64(art.file), 'base64');
      // A photo that covers the page is already the picture of it, and drawing it again would only make it heavier.
      if (file[0] === 0xff) return file;
    }
    const canvas = createCanvas(PAGE.width * SCALE, PAGE.height * SCALE);
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    await drawBackground(ctx, new Studio(brand), background, theme);
    return canvas.encode('png');
  },

  drawLogo: (version, brand, width) =>
    Promise.resolve(drawSvg(brand.assets.text(brand.logo![version]), width * SCALE, brand)),

  async drawEmbed(embed, theme, brand) {
    const [w, h] = [Math.ceil(embed.w), Math.ceil(embed.h)];
    const canvas = createCanvas(w * SCALE, h * SCALE);
    const ctx = canvas.getContext('2d');
    const picture = await loadImage(drawEmbedded(embed, theme, brand, w * SCALE));
    drawContained(ctx, picture, { x: 0, y: 0, w: canvas.width, h: canvas.height });
    return canvas.encode('png');
  },
};
