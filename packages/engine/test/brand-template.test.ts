import {
  baseTemplate,
  build,
  check,
  createBrand,
  createTemplate,
  deckJsonSchema,
  describeCards,
  extendBrand,
  templateFromDeck,
  type Brand,
  type BrandAssets,
} from '@proscenio/engine';
import { describe, expect, it } from 'vitest';
import { decode, deckOf, elementsOf, fakePlatform, files, openPptx } from './helpers.js';

const assets: BrandAssets = { text: () => '<svg viewBox="0 0 40 10"></svg>', base64: () => '' };
const brandOf = (accent: string) => createBrand({ name: 'Test', colors: { accent } }, assets);
const template = (data: Record<string, unknown>, base = baseTemplate()) =>
  createTemplate({ id: 'area', name: 'Area', ...data }, base);

describe('createBrand', () => {
  it('needs only a name and a color', () => {
    const { themes, sizes } = brandOf('#ffcc00');
    expect(themes.light.onAccent).not.toBe('#ffffff');
    expect(themes.dark.background[1]).not.toBe(themes.light.background[1]);
    expect(sizes.title).toBeGreaterThan(sizes.body);
  });

  it('keeps the accent legible as text, whatever the color', () => {
    for (const accent of ['#ffff00', '#07ec7d', '#0000ff', '#111111'])
      expect(brandOf(accent).warnings).toEqual([]);
  });

  it('refuses values that could inject CSS', () => {
    const injected = { name: 'Test', colors: { accent: '#fff000;}body{display:none' } };
    expect(() => createBrand(injected, assets)).toThrow(/#rrggbb/);
    expect(() =>
      createBrand({ name: 'Test', colors: { accent: '#fff000' }, fonts: { family: 'x";}' } }, assets),
    ).toThrow(/letters/);
  });

  it('fills the pages of a single idea with the accent, or with the calmer color of the brand', () => {
    const deck = deckOf({ card: 'statement', statement: 'One idea' });
    const pageOf = (colors: object) => {
      const brand = createBrand({ name: 'Test', colors: { accent: '#5522cc', ...colors } }, assets);
      const { scenes } = check(deck, { template: { ...baseTemplate(), brand } });
      return { theme: scenes[0].theme, text: JSON.stringify(scenes[0].elements) };
    };
    const lightOverrides = { onAccent: '#eeeeff' };
    const same = pageOf({ lightOverrides });
    expect(same.theme.accentPage).toBe('#5522cc');
    expect(same.text).toContain('#eeeeff');
    const calm = pageOf({ accentPage: '#ffe9b0', lightOverrides });
    expect(calm.theme).toMatchObject({ accent: '#5522cc', accentPage: '#ffe9b0', onAccent: '#eeeeff' });
    expect(calm.text).toContain(calm.theme.onAccentPage);
    expect(calm.text).not.toContain('#eeeeff');
  });

  it('keeps the text of a highlighted box legible when the pages of the accent are light', () => {
    const colors = { accent: '#5522cc', accentPage: '#ffe9b0' };
    const brand = createBrand({ name: 'Test', colors }, assets);
    const nodes = [
      { id: 'a', title: 'Top' },
      { id: 'b', title: 'Chosen', parent: 'a', highlight: true },
    ];
    const deck = deckOf({ card: 'hierarchy', title: 'Tree', tree: { nodes } });
    const { scenes } = check(deck, { template: { ...baseTemplate(), brand } });
    const { onAccent, onAccentPage } = scenes[0].theme;
    const chosen = JSON.stringify(scenes[0].elements.filter((e) => JSON.stringify(e).includes('Chosen')));
    expect(chosen).toContain(onAccent);
    expect(chosen).not.toContain(onAccentPage);
  });

  describe('colors that tell series apart', () => {
    const drawWith = (seriesOf: (neutral: string) => string[], count: number) => {
      const { neutral } = brandOf('#0a7d5a').themes.light;
      const lightOverrides = { series: seriesOf(neutral) };
      const brand = createBrand({ name: 'Test', colors: { accent: '#0a7d5a', lightOverrides } }, assets);
      const series = Array.from({ length: count }, (_, i) => ({ name: `Series ${i}`, values: [1, 2] }));
      const deck = deckOf({ card: 'data-chart', title: 'Chart', chart: { labels: ['X', 'Y'], series } });
      const { scenes } = check(deck, { template: { ...baseTemplate(), brand } });
      return { colors: elementsOf(scenes[0], 'chart')[0].colors, neutral };
    };

    it('are the ones the brand chose, and derived ones for the rest', () => {
      const { colors, neutral } = drawWith(() => ['#112233', '#445566'], 3);
      expect(colors).toEqual(['#112233', '#445566', neutral]);
    });

    it('never repeat, even when the brand chose one that would be derived', () => {
      const { colors } = drawWith((neutral) => ['#112233', neutral.toUpperCase()], 5);
      expect(new Set(colors.map((color) => color.toLowerCase())).size).toBe(5);
    });
  });
});

describe('The logo of each page', () => {
  const logosWith = (colors: object) => {
    const brand = createBrand({ name: 'Acme', colors: { accent: '#c02020', ...colors } }, assets);
    const template = { ...baseTemplate(), brand };
    const slides = [
      { card: 'cover', title: 'Hello' },
      { card: 'text-columns', title: 'Page', columns: { items: [{ bullets: ['One'] }] } },
      { card: 'statement', statement: 'One idea' },
    ];
    return check(deckOf(...slides), { template }).scenes.map(({ theme }) => theme.logo);
  };

  it('suits its own background, even when the cover is dark and the pages are light', () => {
    expect(logosWith({ coverLight: '#101020' })).toEqual(['onDark', 'onLight', 'onDark']);
    expect(logosWith({ coverLight: '#ffffff', accentPage: '#ffe9a0' })).toEqual([
      'onLight',
      'onLight',
      'onLight',
    ]);
  });

  it('is the one the brand asks for, when it does', () => {
    const colors = { coverLight: '#101020', lightOverrides: { logo: 'onDark' } };
    expect(logosWith(colors)).toEqual(['onDark', 'onDark', 'onDark']);
  });
});

describe('openings of a brand', () => {
  const brandWith = (openings: Record<string, unknown>) =>
    createBrand({ name: 'Test', colors: { accent: '#0a7d5a' }, openings }, assets);
  const cover = {
    format: 1,
    kind: 'slide',
    id: 'big-cover',
    version: '1.0.0',
    name: 'Big cover',
    purpose: 'Opens the deck.',
    props: { title: { type: 'text', max: 60, required: true } },
    options: { look: { type: 'choice', of: ['night', 'day', 'lost'], default: 'night', about: 'Colors' } },
    background: { join: ['big-', '$style.look'], with: '' },
    body: { type: 'text', role: 'title', paragraphs: [{ text: '$title', size: 'cover' }] },
    example: { title: 'Title' },
  };
  const triangle = {
    kind: 'polygon',
    points: [
      [0, 0],
      [90, 0],
      [0, 90],
    ],
    color: '#ff0000',
  };
  const brand = brandWith({
    'big-night': { background: '#101820', art: { type: 'shapes', shapes: [triangle] } },
    'big-day': { background: '#ffffff', text: '#222222' },
  });
  const template = {
    ...baseTemplate(),
    brand,
    registry: baseTemplate().registry.extend([cover]),
  };
  const slides = ['night', 'day'].map((look) => ({
    card: 'big-cover',
    title: 'Hello',
    style: { 'big-cover': { look } },
  }));

  it('give each slide its page, its artwork and a legible text', () => {
    const { scenes } = check(deckOf(...slides), { template });
    const [night, day] = scenes;
    expect(night.theme.coverBackground[1]).toBe('#101820');
    expect(night.theme.logo).toBe('onDark');
    expect(elementsOf(night, 'text')[0].paragraphs[0].color).toBe('#ffffff');
    expect(day.theme.logo).toBe('onLight');
    expect(elementsOf(day, 'text')[0].paragraphs[0].color).toBe('#222222');
  });

  it('are drawn in HTML and become masters in PowerPoint', async () => {
    const deck = deckOf(...slides);
    const { outputs } = await build(deck, fakePlatform, { template, files, formats: ['html'] });
    expect(decode(outputs.html)).toContain('<polygon points="0,0 90,0 0,90"');
    const read = await openPptx(deck, template);
    expect(await read('ppt/slideLayouts/slideLayout2.xml')).toContain('name="Big night"');
    expect(await read('ppt/slideLayouts/slideLayout3.xml')).toContain('name="Big day"');
  });

  it('say so when a card asks for one the brand does not have', () => {
    const lost = { ...slides[0], style: { 'big-cover': { look: 'lost' } } };
    expect(() => check(deckOf(lost), { template })).toThrow(/no opening "big-lost"/);
  });

  it('warn about contrast and refuse the names of built-in backgrounds', () => {
    expect(brandWith({ pale: { background: '#ffffff', text: '#dddddd' } }).warnings).toEqual([
      expect.stringContaining('opening pale'),
    ]);
    expect(() => brandWith({ cover: { background: '#ffffff' } })).toThrow(/built-in/);
  });

  it('with an accent, draw tables and what stands out for their own background', () => {
    const colorful = createBrand(
      {
        name: 'Test',
        colors: { accent: '#0a7d5a', coverLight: '#101820', coverAccent: '#f3c000' },
        openings: {
          bright: { background: '#f3c000', accent: '#102a6b' },
          plainer: { background: '#101820' },
        },
      },
      assets,
    );
    const page = (id: string, background: string) => ({
      ...cover,
      id,
      props: {},
      options: undefined,
      background,
      body: {
        type: 'stack',
        gap: 0,
        children: [
          { type: 'text', paragraphs: [{ text: 'Number', color: 'accentText' }] },
          { type: 'use', card: 'table', with: { columns: ['A', 'B'], rows: [['1', '2']] } },
        ],
      },
      example: {},
    });
    const names = ['bright', 'plainer', 'cover'];
    const registry = baseTemplate().registry.extend(names.map((name) => page(`${name}-page`, name)));
    const template = { ...baseTemplate(), brand: colorful, registry };
    const { errors, scenes } = check(deckOf(...names.map((name) => ({ card: `${name}-page` }))), {
      template,
    });
    expect(errors).toEqual([]);
    const standsOut = scenes.map(({ elements }) =>
      elements.flatMap((e) => (e.kind === 'text' ? [e.paragraphs[0].color] : [])),
    );
    expect(standsOut).toEqual([['#102a6b'], [scenes[1].theme.coverMuted], ['#f3c000']]);
    expect(scenes.map(({ theme }) => theme.accent)).toEqual(['#102a6b', '#0a7d5a', '#f3c000']);
    const cells = scenes.map(({ elements }) => elements.find((e) => e.kind === 'table')!.rows[1][0].color);
    expect(cells[0]).toBe(colorful.openings.bright.theme.text);
    expect(cells[2]).toBe('#ffffff');
  });
});

describe('palettes of a brand', () => {
  const data = {
    name: 'Test',
    colors: { accent: '#0a7d5a', lightOverrides: { muted: '#445566' } },
    art: { section: { type: 'shapes', shapes: [{ kind: 'circle', x: 0, y: 0, r: 9 }] } },
    palettes: {
      night: {
        purpose: 'Evening events.',
        colors: { accent: '#5522cc', lightOverrides: { border: '#ccbbff' } },
        art: { cover: { type: 'shapes', shapes: [{ kind: 'circle', x: 0, y: 0, r: 5 }] } },
      },
    },
    openings: { 'night-cover': { background: '#101820', palette: 'night' } },
  };
  const brand = createBrand(data, assets);
  const night = {
    format: 1,
    kind: 'slide',
    id: 'night-cover',
    version: '1.0.0',
    name: 'Night cover',
    purpose: 'Opens the deck.',
    props: { title: { type: 'text', max: 60, required: true } },
    background: 'night-cover',
    body: { type: 'text', role: 'title', paragraphs: [{ text: '$title', size: 'cover' }] },
    example: { title: 'Title' },
  };
  const base = { ...baseTemplate(), brand, registry: baseTemplate().registry.extend([night]) };
  const [cover, section] = [
    { card: 'night-cover', title: 'Hello' },
    { card: 'section', title: 'Part' },
  ];
  const accents = (deck: object, template = base) =>
    check(deck, { template }).scenes.map(({ theme }) => theme.accent);

  it('derive what they leave out, over the choices of the brand', () => {
    const { themes, art } = brand.palettes.night;
    expect(themes.light).toMatchObject({ accent: '#5522cc', border: '#ccbbff', muted: '#445566' });
    expect(themes.light.box).not.toBe(brand.themes.light.box);
    expect(Object.keys(art).sort()).toEqual(['cover', 'section']);
  });

  it('reach every slide when the first one is a cover that goes with them', () => {
    expect(accents(deckOf(cover, section))).toEqual(['#5522cc', '#5522cc']);
    expect(accents(deckOf(section, cover))).toEqual(['#0a7d5a', '#0a7d5a']);
  });

  it('follow the deck first, then the template, then the cover', () => {
    const dark = template({ palette: 'night' }, base);
    const plain = template({ palette: 'default' }, base);
    expect(accents({ ...deckOf(cover), palette: 'default' })).toEqual(['#0a7d5a']);
    expect(accents({ ...deckOf(section), palette: 'night' })).toEqual(['#5522cc']);
    expect(accents(deckOf(section), dark)).toEqual(['#5522cc']);
    expect(accents({ ...deckOf(section), palette: 'default' }, dark)).toEqual(['#0a7d5a']);
    expect(accents(deckOf(cover), plain)).toEqual(['#0a7d5a']);
  });

  it('pass from a template to the ones that extend it, as long as the brand is the same', () => {
    const dark = template({ palette: 'night' }, base);
    const extend = (again: typeof brand) => createTemplate({ id: 'area', name: 'Area' }, dark, again).palette;
    expect(extend(createBrand(data, assets))).toBe('night');
    expect(extend(createBrand({ name: 'Other', colors: { accent: '#ff0000' } }, assets))).toBeUndefined();
  });

  it('draw the page with the colors and the artwork the scenes were measured with', async () => {
    const { outputs } = await build(deckOf(cover, { card: 'cover', title: 'Again' }), fakePlatform, {
      template: base,
      files,
      formats: ['html'],
    });
    const html = decode(outputs.html);
    expect(html).toContain('r="5"');
    expect(html).toContain('#5522cc');
    expect(html).not.toContain('#0a7d5a');
  });

  it('are refused by name when they do not exist', () => {
    const { errors } = check({ ...deckOf(cover), palette: 'noon' }, { template: base });
    expect(errors).toEqual([
      { target: 'palette', message: expect.stringContaining('Use: default, night') as string },
    ]);
    expect(check({ ...deckOf(section), palette: 'noon' }).errors[0].message).toContain('It has none');
    expect(() => template({ palette: 'noon' }, base)).toThrow(/"noon"/);
    const lost = { ...data, openings: { lost: { background: '#101820', palette: 'noon' } } };
    expect(() => createBrand(lost, assets)).toThrow(/opening "lost".*"noon"/);
    expect(() => createBrand({ ...data, palettes: { default: { colors: {} } } }, assets)).toThrow(/default/);
  });

  it('say which one has little contrast', () => {
    const palettes = { faint: { colors: { lightOverrides: { text: '#dddddd' } } } };
    const { warnings } = createBrand({ ...data, palettes, openings: {} }, assets);
    expect(warnings[0]).toMatch(/^palette faint, light theme: text on background/);
  });

  it('are explained to the AI only when the brand has them', () => {
    const { registry } = base;
    expect(describeCards(registry, brand)).toContain('- night: Evening events.');
    expect(describeCards(registry, baseTemplate().brand)).toBe(describeCards(registry));
    expect(deckJsonSchema(registry, brand).properties).toHaveProperty('palette.enum', ['default', 'night']);
    expect(deckJsonSchema(registry).properties).not.toHaveProperty('palette');
  });

  it('stay in the template made from a deck that chose one', () => {
    const made = templateFromDeck({ ...deckOf(section), palette: 'night' }, { id: 'launch' });
    expect(accents(deckOf(section), template(made, base))).toEqual(['#5522cc']);
  });
});

describe('createTemplate', () => {
  it('adds to the one it extends', () => {
    const company = template({
      id: 'company',
      styles: { table: { header: 'line' } },
      guidelines: ['Short titles.'],
    });
    const area = template(
      { styles: { flow: { connector: 'chevron' } }, guidelines: ['Cite the source.'] },
      company,
    );
    expect(area.styles).toEqual({ table: { header: 'line' }, flow: { connector: 'chevron' } });
    expect(area.guidelines).toEqual(['Short titles.', 'Cite the source.']);
    expect(area.lineage).toEqual(['company@1.0.0', 'area@1.0.0']);
  });

  it('cannot change what its base locked', () => {
    const company = template({ id: 'company', locked: ['brand', 'table'] });
    expect(() => template({ styles: { table: { header: 'line' } } }, company)).toThrow(
      /"table" is locked by "company"/,
    );
    expect(() => createTemplate({ id: 'area', name: 'Area' }, company, brandOf('#ff0000'))).toThrow(
      /"brand" is locked/,
    );
  });

  it('refuses options that do not exist', () => {
    expect(() => template({ styles: { table: { header: 'neon' } } })).toThrow(/neon|header/);
  });

  it('turns a limit into an error only when it is locked', () => {
    const slide = { card: 'section', title: 'One' };
    const limited = (locked: string[]) =>
      check(deckOf(slide, slide), { template: template({ limits: { slides: 1 }, locked }) });
    expect(limited([]).errors).toEqual([]);
    expect(limited([]).warnings).toHaveLength(1);
    expect(limited(['slides']).errors).toHaveLength(1);
  });
});

describe('templateFromDeck', () => {
  const steps = [{ title: 'A' }, { title: 'B' }];
  const flow = { card: 'process', title: 'Flow', flow: { steps } };

  it('keeps a look every slide of a kind shares as the default, and the slides as starting pages', () => {
    const data = templateFromDeck(deckOf({ ...flow, style: { flow: { connector: 'chevron' } } }), {
      id: 'launch',
    });
    expect(data.styles).toEqual({ flow: { connector: 'chevron' } });
    expect(data.pages).toHaveLength(1);
    expect(template(data).styles.flow).toEqual({ connector: 'chevron' });
  });

  it('turns a look only one slide has into a variant', () => {
    const data = templateFromDeck(deckOf({ ...flow, style: { flow: { connector: 'chevron' } } }, flow), {
      id: 'launch',
    });
    expect(data.styles).toEqual({});
    expect(Object.keys(data.variants)).toEqual(['process-slide-1']);
    const { errors } = check({ title: 'New', slides: data.pages }, { template: template(data) });
    expect(errors).toEqual([]);
  });
});

describe('marks of a brand', () => {
  /** A PNG described only by its header, which is all the layout reads. */
  const png = (width: number, height: number) => {
    const bytes = Buffer.alloc(33);
    bytes.writeUInt32BE(0x89504e47, 0);
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    return bytes.toString('base64');
  };
  const encoded: Record<string, string> = { 'white.png': png(200, 100), 'color.png': png(100, 100) };
  const pictures = { text: () => '', base64: (file: string) => encoded[file] ?? '' };
  const client = {
    openings: { client: { background: '#101820' } },
    marks: { 'client-logo': { onDark: 'white.png', onLight: 'color.png', alt: 'Client' } },
  };
  const card = (id: string, background?: string) => ({
    format: 1,
    kind: 'slide',
    id,
    version: '1.0.0',
    name: id,
    purpose: 'Shows a mark.',
    background,
    props: {},
    body: { type: 'draw', block: 'mark', settings: { name: 'client-logo', height: 80, align: 'right' } },
    example: {},
  });
  const templateOf = (brand: Brand) =>
    createTemplate(
      { id: 'test', name: 'Test', cards: [card('client-cover', 'client'), card('page')] },
      baseTemplate(),
      brand,
    );
  const agency = createBrand({ name: 'Agency', colors: { accent: '#0a7d5a' } }, assets);
  const deck = deckOf({ card: 'client-cover' }, { card: 'page' });

  it('shows the version that is legible on each page, whole and in its place', () => {
    const { errors, scenes } = check(deck, { template: templateOf(extendBrand(agency, client, pictures)) });
    expect(errors).toEqual([]);
    expect(scenes.map((scene) => elementsOf(scene, 'mark'))).toEqual([
      [expect.objectContaining({ x: 1120, y: 0, w: 160, h: 80 })],
      [expect.objectContaining({ x: 1200, y: 0, w: 80, h: 80 })],
    ]);
  });

  it('draws in HTML and in PowerPoint', async () => {
    const template = templateOf(extendBrand(agency, client, pictures));
    const { outputs } = await build(deck, fakePlatform, { template, formats: ['html'] });
    expect(decode(outputs.html)).toContain(`src="data:image/png;base64,${encoded['white.png']}"`);
    const part = await openPptx(deck, template);
    expect(await part('ppt/slides/slide1.xml')).toContain('descr="Client"');
  });

  it('leaves the brand as it was, and says which marks exist', () => {
    extendBrand(agency, client, pictures);
    expect(agency.marks).toEqual({});
    const other = { ...client, marks: { signature: client.marks['client-logo'] } };
    const { errors } = check(deck, { template: templateOf(extendBrand(agency, other, pictures)) });
    expect(errors[0].message).toMatch(/"client-logo".*Use: signature/);
  });

  it('refuses a file that is not a picture', () => {
    const lost = { marks: { lost: { onDark: 'lost.png', alt: 'Lost' } } };
    expect(() => extendBrand(agency, lost, pictures)).toThrow(/"lost.png" of the mark "lost"/);
  });
});
