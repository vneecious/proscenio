import { readFileSync } from 'node:fs';
import {
  baseTemplate,
  build,
  builtInRegistry,
  createBrand,
  createTemplate,
  parseTemplate,
  withOfficeFonts,
  type OutputFormat,
} from '@proscenio/engine';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { toEot } from '../src/render/pptx/embedded-fonts.js';
import { decode, deckOf, fakePlatform, files, openPptx } from './helpers.js';

const process = {
  card: 'process',
  title: 'From brief to delivery',
  flow: { steps: [{ title: 'Brief' }, { title: 'Concept' }, { title: 'Delivery' }] },
};
const chart = (changes: Record<string, unknown>) => ({
  card: 'data-chart',
  title: 'Sales',
  chart: {
    labels: ['Site', 'Fairs', 'Stores'],
    series: [{ name: 'Sales', values: [55, 30, 15] }],
    ...changes,
  },
});
const htmlOf = async (format: 'html' | 'presenter' | 'review', ...slides: Record<string, unknown>[]) =>
  decode((await build(deckOf(...slides), fakePlatform, { files, formats: [format] })).outputs[format]);

describe('HTML', () => {
  it('escapes everything that comes from the deck', async () => {
    const html = await htmlOf('html', { ...process, title: '<img src=x onerror=alert(1)>' });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
  });

  it('keeps speaker notes out of the version for the audience', async () => {
    const slide = { ...process, notes: 'Do not show this\n<b>or this' };
    expect(await htmlOf('html', slide)).not.toContain('Do not show this');
    for (const format of ['presenter', 'review'] as const)
      expect(await htmlOf(format, slide)).toContain('Do not show this<br>&lt;b&gt;or this');
  });

  it('asks for changes only in the review version', async () => {
    expect(await htmlOf('presenter', process)).not.toContain('#review');
    expect(await htmlOf('review', process)).toContain('#review');
  });

  it('has a presenter version only when there are notes, unless asked for', async () => {
    const formatsOf = async (slide: Record<string, unknown>, formats?: OutputFormat[]) =>
      Object.keys((await build(deckOf(slide), fakePlatform, { files, formats })).outputs);
    expect(await formatsOf(process)).not.toContain('presenter');
    expect(await formatsOf({ ...process, notes: 'Pause here' })).toContain('presenter');
    expect(await formatsOf(process, ['presenter'])).toEqual(['presenter']);
  });

  it('opens the details of a chart in place', async () => {
    const details = [{ label: 'Site', labels: ['Search', 'Social'], values: [35, 20] }];
    const html = await htmlOf('html', chart({ type: 'pie', details }));
    expect(html).toContain('data-level="0"');
    expect(html).toContain('Search');
  });

  it('does not depend on the network', async () => {
    expect(await htmlOf('html', process)).not.toMatch(/(src|href)="https?:/);
  });
});

describe('the mark of a draft', () => {
  const draft = { ...deckOf(process), status: 'draft' as const, language: 'pt-BR' };

  it('can be told from the content in HTML', async () => {
    const { outputs } = await build(draft, fakePlatform, { files, formats: ['html'] });
    expect(decode(outputs.html)).toMatch(/<div class="text draft"[^>]*><p[^>]*>Rascunho</);
    expect(await htmlOf('html', process)).not.toContain('class="text draft"');
  });

  it('is an editable text in PowerPoint, and never the title', async () => {
    const xml = await (await openPptx(draft))('ppt/slides/slide1.xml');
    const shapes = [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(([shape]) => shape);
    const marks = shapes.filter((shape) => shape.includes('<a:t>Rascunho</a:t>'));
    expect(marks).toHaveLength(1);
    expect(marks[0]).not.toContain('<p:ph');
  });
});

describe('PowerPoint', () => {
  it('keeps the paragraphs of speaker notes', async () => {
    const read = await openPptx(deckOf({ ...process, notes: 'First & only\n\nLast' }));
    const xml = await read('ppt/notesSlides/notesSlide1.xml');
    const paragraphs = [...xml.matchAll(/<a:p>.*?<\/a:p>/gs)].map(([p]) => /<a:t>([^<]*)/.exec(p)?.[1]);
    expect(paragraphs.slice(0, 3)).toEqual(['First &amp; only', '', 'Last']);
  });

  it('keeps the title as a real title and the text editable', async () => {
    const xml = await (await openPptx(deckOf(process)))('ppt/slides/slide1.xml');
    expect(xml).toMatch(/type="title"/);
    for (const text of ['From brief to delivery', 'Brief', 'Concept', 'Delivery'])
      expect(xml).toContain(`<a:t>${text}</a:t>`);
  });

  describe('on a slide whose card names no title', () => {
    const open = async (body: Record<string, unknown>) => {
      const card = { ...builtInRegistry().findSlide('statement')!, id: 'own', frame: undefined, body };
      const template = createTemplate(
        parseTemplate({ id: 'own', name: 'Own', cards: [card] }),
        baseTemplate(),
      );
      const read = await openPptx(deckOf({ card: 'own', statement: 'Clear Night' }), template);
      const xml = await read('ppt/slides/slide1.xml');
      return [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)]
        .map(([shape]) => shape)
        .filter((s) => s.includes('<p:ph'));
    };
    const text = (content: string, size: number) => ({ type: 'text', paragraphs: [{ text: content, size }] });

    it('makes the largest text the title', async () => {
      const titles = await open({ type: 'stack', children: [text('Plan', 20), text('$statement', 40)] });
      expect(titles).toHaveLength(1);
      expect(titles[0]).toContain('<a:t>Clear Night</a:t>');
    });

    it('leaves no empty title when there is no text', async () => {
      expect(await open({ type: 'line', color: 'text' })).toEqual([]);
    });
  });

  it('glues connectors to shapes that exist, and never repeats an id', async () => {
    const xml = await (await openPptx(deckOf(process)))('ppt/slides/slide1.xml');
    const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
    const glued = [...xml.matchAll(/<a:(?:st|end)Cxn id="(\d+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(glued).toHaveLength(4);
    for (const id of glued) expect(ids).toContain(id);
  });

  it.each([
    ['pie', '<c:pieChart>'],
    ['donut', '<c:doughnutChart>'],
    ['column', '<c:barChart>'],
    ['line', '<c:lineChart>'],
    ['area', '<c:areaChart>'],
  ])('writes a native %s chart', async (type, element) => {
    const read = await openPptx(deckOf(chart({ type })));
    expect(await read(/^ppt\/charts\/chart\d+\.xml$/)).toContain(element);
  });

  it('writes XML that PowerPoint can read, whatever the texts have', async () => {
    const strange = (text: string) => `${text} & <b> "x"\u000b\u0002`;
    const template = { ...baseTemplate(), brand: { ...baseTemplate().brand, name: strange('Farol') } };
    const labels = ['Site', 'Fairs', 'Stores'].map(strange);
    const deck = {
      ...deckOf({ ...process, title: strange('Flow'), notes: strange('Say') }, chart({ labels })),
      title: strange('Plan'),
    };
    const { outputs } = await build(deck, fakePlatform, { template, files, formats: ['pptx'] });
    const zip = await JSZip.loadAsync(outputs.pptx!);
    const sheet = await zip.file(/\.xlsx$/)[0].async('uint8array');
    const parts = [zip, await JSZip.loadAsync(sheet)].flatMap((file) => file.file(/\.(xml|rels)$/));
    for (const part of parts) {
      const xml = await part.async('string');
      expect(xml, part.name).not.toMatch(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i);
      // eslint-disable-next-line no-control-regex
      expect(xml, part.name).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
    }
    expect(await zip.file('docProps/app.xml')!.async('string')).toContain('Farol &amp; &lt;b&gt;');
  });

  it('declares only the parts it has', async () => {
    const read = await openPptx(deckOf(process, chart({})));
    const parts = [...(await read('[Content_Types].xml')).matchAll(/PartName="\/([^"]+)"/g)].map((m) => m[1]);
    for (const part of parts) await expect(read(part)).resolves.toBeDefined();
  });
});

describe('pictures in PowerPoint', () => {
  const photo = (settings: Record<string, unknown>) => ({
    ...builtInRegistry().findComponent('image')!,
    id: 'snapshot',
    // Narrow, because a circle as wide as the slide would not fit in its height.
    body: { type: 'draw', block: 'image', settings, pad: [0, 900, 0, 0] },
  });
  const shapeOf = async (settings: Record<string, unknown>) => {
    const data = parseTemplate({ id: 'photos', name: 'Photos', cards: [photo(settings)] });
    const block = { card: 'snapshot', file: 'a.png', alt: 'A lamp' };
    const deck = deckOf({ card: 'composition', title: 'Photo', areas: [{ blocks: [block] }] });
    const read = await openPptx(deck, createTemplate(data, baseTemplate()));
    const xml = await read('ppt/slides/slide1.xml');
    return /<p:pic>.*?prst="(\w+)"/s.exec(xml)?.[1];
  };

  it.each([
    [{ cover: true }, 'rect'],
    [{ cover: true, radius: 20 }, 'roundRect'],
    [{ circle: true }, 'ellipse'],
  ])('draws %j as %s', async (settings, shape) => {
    expect(await shapeOf(settings)).toBe(shape);
  });
});

describe('build', () => {
  it('builds nothing while there are errors', async () => {
    const { errors, outputs } = await build(deckOf({ card: 'nothing' }), fakePlatform);
    expect(errors).toHaveLength(1);
    expect(outputs).toEqual({});
  });
});

describe('fonts in PowerPoint', () => {
  const FONTS = 'brands/pirilume/fonts';
  const assets = {
    text: () => '',
    base64: (file: string) => readFileSync(`${FONTS}/${file}`).toString('base64'),
  };
  const brandOf = (fonts: Record<string, unknown>) =>
    createBrand({ name: 'Test', colors: { accent: '#5522cc' }, fonts }, assets);
  const open = (fonts: Record<string, unknown>) =>
    openPptx(deckOf(process), { ...baseTemplate(), brand: brandOf(fonts) });
  const embedded = {
    family: 'Figtree',
    officeFiles: [
      { family: 'Figtree', file: 'figtree-regular.ttf' },
      { family: 'Figtree', bold: true, file: 'figtree-bold.ttf' },
      { family: 'Manrope', file: 'manrope-regular.ttf' },
    ],
  };

  it('asks for the fonts of the brand', async () => {
    const slide = await (await open({ family: 'Body Font', heading: 'Title Font' }))('ppt/slides/slide1.xml');
    expect(slide).toContain('typeface="Body Font"');
    expect(slide).toContain('typeface="Title Font"');
  });

  it('uses one font in the whole file when the brand names it', async () => {
    const fonts = { family: 'Body Font', heading: 'Title Font', office: 'Arial' };
    expect(await (await open(fonts))('ppt/slides/slide1.xml')).not.toMatch(/Body Font|Title Font/);
    expect(brandOf(fonts).warnings).toEqual([]);
  });

  it('puts inside the file the faces it uses, and only those', async () => {
    const read = await open(embedded);
    const presentation = await read('ppt/presentation.xml');
    expect(presentation).toContain('embedTrueTypeFonts="1"');
    expect(presentation).toContain(
      '<p:embeddedFontLst><p:embeddedFont><p:font typeface="Figtree"/><p:regular r:id="rIdFont1"/><p:bold r:id="rIdFont2"/></p:embeddedFont></p:embeddedFontLst>',
    );
    expect(await read('ppt/_rels/presentation.xml.rels')).toContain('Target="fonts/font2.fntdata"');
    await expect(read('ppt/fonts/font3.fntdata')).rejects.toThrow();
    expect(await read('[Content_Types].xml')).toContain('Extension="fntdata"');
  });

  it('wraps each face in the container PowerPoint reads', () => {
    const [regular] = brandOf(embedded).officeFonts;
    const eot = toEot(regular);
    const view = new DataView(eot.buffer);
    expect(view.getUint32(0, true)).toBe(eot.length);
    expect(view.getUint32(4, true)).toBe(regular.data.length);
    expect(view.getUint16(34, true)).toBe(0x504c);
    expect(view.getUint16(82, true)).toBe('Figtree'.length * 2);
    expect(Buffer.from(eot.subarray(-regular.data.length)).equals(Buffer.from(regular.data))).toBe(true);
  });

  it.each([
    [{ family: 'Other', file: 'figtree-regular.ttf' }, /calls itself "Figtree"/],
    [{ family: 'Figtree', bold: true, file: 'figtree-regular.ttf' }, /not a bold face/],
    [{ family: 'Figtree', file: 'figtree-latin-wght-normal.woff2' }, /not a TrueType file/],
  ])('refuses a file PowerPoint would ignore (%#)', (file, message) => {
    expect(() => brandOf({ family: 'Figtree', officeFiles: [file] })).toThrow(message);
  });

  it('takes the faces later, and then has nothing to warn about', () => {
    const { officeFiles, ...fonts } = embedded;
    const brand = brandOf(fonts);
    const complete = withOfficeFonts(brand, officeFiles, brand.assets);
    expect(complete.officeFonts).toEqual(brandOf(embedded).officeFonts);
    expect(complete.warnings).toEqual([]);
  });

  it('warns when the reader may see another font', () => {
    expect(brandOf(embedded).warnings).toEqual([]);
    expect(brandOf({ family: 'Figtree' }).warnings.join()).toMatch(/does not have it installed/);
    expect(brandOf({ family: 'Figtree', office: 'Wide Font' }).warnings.join()).toMatch(/not measured/);
  });
});
