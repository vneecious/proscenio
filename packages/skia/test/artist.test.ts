import { build, check, createBrand, type Deck } from '@proscenio/engine';
import { deckFiles, loadTemplate, readJson } from '@proscenio/cli';
import { decodePDFRawStream, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream } from 'pdf-lib';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { skiaArtist } from '../src/index.js';

const template = loadTemplate('pirilume', 'examples');
const files = deckFiles('examples');
const example = readJson('examples/launch.json') as Deck;
const deckOf = (...slides: Record<string, unknown>[]) =>
  ({ title: 'Test', slides: slides.map((slide, i) => ({ id: `slide-${i + 1}`, ...slide })) }) as Deck;
const embed = (format: 'svg' | 'html', markup: string) =>
  deckOf({
    card: 'composition',
    title: 'Drawing',
    areas: [{ blocks: [{ card: 'embed', format, markup, alt: 'A drawing', width: 600, height: 240 }] }],
  });
const drawPdf = async (deck: Deck) => {
  const { errors, outputs } = await build(deck, skiaArtist, { template, files, formats: ['pdf'] });
  if (!outputs.pdf) throw new Error(JSON.stringify(errors));
  return PDFDocument.load(outputs.pdf, { updateMetadata: false });
};

/** The parts of a PDF as a screen reader finds them: what each one is, and what it says. */
function readTags(pdf: PDFDocument): [string, string][] {
  const found: [string, string][] = [];
  const visit = (value: unknown): void => {
    if (!(value instanceof PDFDict)) return;
    const said = value.lookup(PDFName.of('ActualText')) ?? value.lookup(PDFName.of('Alt'));
    const type = value.lookup(PDFName.of('S'), PDFName).decodeText();
    found.push([type, said instanceof PDFHexString ? said.decodeText() : '']);
    visitAll(value);
  };
  const visitAll = (parent: PDFDict) => {
    const children = pdf.context.lookup(parent.get(PDFName.of('K')));
    if (children && 'asArray' in children)
      for (const child of (children as { asArray: () => never[] }).asArray())
        visit(pdf.context.lookup(child));
  };
  visitAll(pdf.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict));
  return found;
}

describe('PDF', () => {
  it('has one page for each slide, in the size of a slide', async () => {
    const pages = (await drawPdf(example)).getPages();
    expect(pages).toHaveLength(example.slides.length);
    expect(pages[0].getSize()).toEqual({ width: 960, height: 540 });
  });

  it('says to a screen reader what each part is', async () => {
    const pdf = await drawPdf({ ...example, language: 'pt-BR' });
    const tags = readTags(pdf);
    expect(tags).toContainEqual(['H2', 'Clear Night']);
    expect(tags).toContainEqual(['TH', 'Model']);
    expect(tags).toContainEqual(['TD', 'Hanging over the table']);
    expect(tags).toContainEqual(['Figure', 'Sales. Sales: Site 55%, Fairs 30%, Partner stores 15%']);
    expect(tags.filter(([type]) => type === 'Sect')).toHaveLength(example.slides.length);
    expect(pdf.catalog.lookup(PDFName.of('Lang'), PDFHexString).decodeText()).toBe('pt-BR');
  });

  it('leaves no mark of the tags in the drawing, and closes each tag', async () => {
    const pdf = await drawPdf(example);
    for (const page of pdf.getPages()) {
      const stream = page.node.lookup(PDFName.of('Contents'));
      const drawing = Buffer.from(decodePDFRawStream(stream as PDFRawStream).decode()).toString('latin1');
      expect(drawing).not.toContain('7 7 .25 .25 re');
      expect(drawing.match(/\b(BDC|BMC)\b/g)?.length).toBe(drawing.match(/\bEMC\b/g)?.length);
    }
  });
});

describe('pictures for PowerPoint', () => {
  const { brand } = template;
  const theme = brand.themes.light;

  it('uses the photo of a background as it is', async () => {
    const picture = await skiaArtist.drawBackground('cover', theme, brand);
    expect(Buffer.from(picture).toString('base64')).toBe(brand.assets.base64('art/cover.jpg'));
  });

  it('draws a background made of colors and shapes', async () => {
    const drawn = createBrand(
      {
        name: 'Shapes',
        colors: { accent: '#0a7d5a' },
        art: {
          cover: { type: 'shapes', shapes: [{ kind: 'rect', x: 0, y: 0, w: 640, h: 720, color: '#ff0000' }] },
        },
      },
      { text: () => '', base64: () => '' },
    );
    const picture = PNG.sync.read(
      Buffer.from(await skiaArtist.drawBackground('cover', drawn.themes.light, drawn)),
    );
    expect([picture.width, picture.height]).toEqual([1920, 1080]);
    expect([...picture.data.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
  });

  it('draws the logo over nothing', async () => {
    const picture = PNG.sync.read(Buffer.from(await skiaArtist.drawLogo('onDark', brand, 900)));
    expect(picture.width).toBe(1350);
    expect(picture.data[3]).toBe(0);
  });

  it('draws an SVG with the colors of the brand', async () => {
    const markup = '<svg viewBox="0 0 600 240"><rect width="600" height="240" fill="var(--accent)"/></svg>';
    const { scenes } = check(embed('svg', markup), { template, files });
    const element = scenes[0].elements.find((e) => e.kind === 'embed')!;
    const picture = PNG.sync.read(Buffer.from(await skiaArtist.drawEmbed(element, scenes[0].theme, brand)));
    expect([picture.width, picture.height]).toEqual([900, 360]);
    expect([...picture.data.subarray(0, 4)]).toEqual([0x4a, 0x2b, 0xff, 255]);
  });
});

it('refuses an HTML drawing instead of leaving it out', async () => {
  const deck = embed('html', '<p>Hello</p>');
  const { errors, outputs } = await build(deck, skiaArtist, { template, files, formats: ['pptx'] });
  expect(outputs).toEqual({});
  expect(errors).toEqual([
    {
      target: expect.stringContaining('slide-1/') as string,
      message: expect.stringContaining('Make it as SVG') as string,
    },
  ]);
  const page = await build(deck, skiaArtist, { template, files, formats: ['html'] });
  expect(page.errors).toEqual([]);
});

it('refuses a brand whose fonts are on the network', async () => {
  const web = { ...template, brand: { ...template.brand, fonts: { ...template.brand.fonts, web: true } } };
  await expect(build(example, skiaArtist, { template: web, files, formats: ['pdf'] })).rejects.toThrow(
    'takes its fonts from the network',
  );
});

it('finds a text that goes out of its box', async () => {
  const { scenes, brand } = check(example, { template, files });
  const elements = scenes[1].elements.map((e) => (e.kind === 'text' ? { ...e, h: 10 } : e));
  const drawing = { deck: example, brand, files, scenes: [scenes[0], { ...scenes[1], elements }] };
  const found = await skiaArtist.findOverflow(drawing);
  expect(found.length).toBeGreaterThan(0);
  expect(found.every((target) => target.startsWith(scenes[1].id))).toBe(true);
});

describe('texts of a drawing', () => {
  const svg = (inside: string) => embed('svg', `<svg viewBox="0 0 600 240">${inside}</svg>`);
  const findCut = async (deck: Deck) => {
    const { warnings } = await build(deck, skiaArtist, { template, files, formats: [] });
    return warnings.map(({ target }) => target);
  };

  it('warns when one goes over the edge, where it would be cut', async () => {
    const line = 'A long line that nobody broke, so it goes on after the edge of the drawing';
    const cut = await findCut(svg(`<text x="20" y="60" font-size="24">${line}</text>`));
    expect(cut).toHaveLength(1);
    expect(cut[0]).toContain('slide-1');
  });

  it('accepts one that fits, also when a shape leaves the drawing on purpose', async () => {
    const shape = '<circle cx="600" cy="0" r="90"/>';
    expect(await findCut(svg(`${shape}<text x="20" y="60" font-size="24">Short</text>`))).toEqual([]);
  });
});
