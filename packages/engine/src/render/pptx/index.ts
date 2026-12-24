/** Editable PowerPoint: every element of a scene becomes a native object. */
import JSZip from 'jszip';
import type { Brand, LogoVersion } from '../../brand/brand.js';
import type { DeckFiles } from '../../deck/check.js';
import type { Deck } from '../../deck/deck.js';
import {
  PAGE,
  type Background,
  type PageBackground,
  type Scene,
  type SceneElement,
} from '../../layout/scene.js';
import type { Platform } from '../../platform.js';
import { toBase64 } from '../bytes.js';
import { artOf, backgroundColors, backgroundPage, logoPage } from '../html.js';
import { embedPage } from '../embed.js';
import { imageDataUri, imageSize } from '../image.js';
import { escape } from '../markup.js';
import {
  addChart,
  addImage,
  addLine,
  addPath,
  addTable,
  addText,
  areaOf,
  setPageNumber,
  TITLE_PLACEHOLDER,
} from './elements.js';
import { embedFonts } from './embedded-fonts.js';
import { postProcess, titleOf } from './post-process.js';
import { createPptx, type MasterObject, type Pptx, type PptxSlide } from './pptxgen.js';
import { hex, inches, points } from './units.js';
import { dropControls } from './controls.js';

const LOGO_WIDTH = 900;
const MASTER_NAMES: Record<Background, string> = {
  cover: 'Cover',
  section: 'Section',
  closing: 'Closing',
  accent: 'Statement',
  plain: 'Content',
  coverPlain: 'Plain opening',
};

export interface PptxInput {
  deck: Deck;
  scenes: readonly Scene[];
  brand: Brand;
  files: DeckFiles;
  platform: Platform;
}

const pngUri = (bytes: Uint8Array) => `image/png;base64,${toBase64(bytes)}`;
const masterName = (background: PageBackground): string =>
  MASTER_NAMES[background as Background] ??
  background.charAt(0).toUpperCase() + background.slice(1).replaceAll('-', ' ');
const masterKey = ({ background, theme }: Scene) => `${background}|${theme.background.join()}`;

export async function renderPptx({ files, platform, ...input }: PptxInput): Promise<Uint8Array> {
  const { deck } = input;
  const scenes = dropControls(input.scenes);
  const brand = { ...input.brand, name: dropControls(input.brand.name) };
  const pptx = createPptx();
  pptx.defineLayout({ name: 'WIDE', width: inches(PAGE.width), height: inches(PAGE.height) });
  pptx.layout = 'WIDE';
  pptx.title = dropControls(deck.title);
  pptx.author = brand.name;
  // PptxGenJS escapes the title and the author, but not the company.
  pptx.company = escape(brand.name);
  pptx.theme = { headFontFace: brand.fonts.officeHeading, bodyFontFace: brand.fonts.office };

  const masters = await defineMasters(pptx, scenes, brand, platform);
  const logos = await drawLogos(scenes, brand, platform);
  const embeds = await drawEmbeds(scenes, brand, platform);
  const elementsByName = scenes.map((scene) => new Map(scene.elements.map((e, i) => [nameOf(e, i), e])));
  for (const scene of scenes) {
    const slide = pptx.addSlide({ masterName: masters.get(masterKey(scene)) });
    const title = titleOf(scene);
    scene.elements.forEach((e, i) =>
      addElement(pptx, slide, e, nameOf(e, i), {
        brand,
        files,
        embeds,
        logo: logos.get(scene.theme.logo),
        version: scene.theme.logo,
        isTitle: e === title,
      }),
    );
    if (scene.notes) slide.addNotes(scene.notes);
  }
  const zip = await JSZip.loadAsync(await pptx.write({ outputType: 'uint8array' }));
  await postProcess(zip, { scenes, elementsByName, language: deck.language ?? brand.language });
  await embedFonts(zip, brand);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** Unique inside a slide. The number is removed at the end. */
const nameOf = (e: SceneElement, index: number): string =>
  `${('target' in e && e.target) || e.kind} #${index}`;

/** One master per combination of background and theme, each with a real title placeholder. */
async function defineMasters(
  pptx: Pptx,
  scenes: readonly Scene[],
  brand: Brand,
  platform: Platform,
): Promise<Map<string, string>> {
  const masters = new Map<string, string>();
  for (const scene of scenes) {
    const { background, theme } = scene;
    if (masters.has(masterKey(scene))) continue;
    const colors = backgroundColors(background, theme);
    const isFlat = !artOf(background, brand) && new Set(colors).size === 1;
    const taken = new Set(masters.values());
    let title = masterName(background);
    for (let copy = 2; taken.has(title); copy++) title = `${masterName(background)} ${copy}`;
    const fill = isFlat
      ? { color: hex(colors[0]) }
      : { data: pngUri(await platform.screenshot(backgroundPage(background, theme, brand), PAGE)) };
    const position = { x: inches(72), y: inches(48), w: inches(1136), h: inches(60) };
    const style = {
      margin: 0,
      fontFace: brand.fonts.officeHeading,
      fontSize: points(brand.sizes.title),
      color: hex(theme.text),
      align: 'left',
      valign: 'top',
    };
    const placeholder = {
      options: { name: TITLE_PLACEHOLDER, type: 'title', ...position, ...style },
      text: '',
    };
    pptx.defineSlideMaster({
      title,
      background: fill,
      objects: [{ placeholder } as unknown as MasterObject],
    });
    masters.set(masterKey(scene), title);
  }
  return masters;
}

async function drawLogos(
  scenes: readonly Scene[],
  brand: Brand,
  platform: Platform,
): Promise<Map<string, string>> {
  const { logo } = brand;
  const drawn = new Map<string, string>();
  if (!logo) return drawn;
  const versions = new Set(
    scenes.filter((scene) => scene.elements.some((e) => e.kind === 'logo')).map((scene) => scene.theme.logo),
  );
  const height = Math.round(LOGO_WIDTH / logo.ratio);
  for (const version of versions) {
    const page = logoPage(brand.assets.text(logo[version]), LOGO_WIDTH, height);
    drawn.set(
      version,
      pngUri(await platform.screenshot(page, { width: LOGO_WIDTH, height, transparent: true })),
    );
  }
  return drawn;
}

/** Embeds have no equivalent in PowerPoint, so they go in as pictures. */
async function drawEmbeds(
  scenes: readonly Scene[],
  brand: Brand,
  platform: Platform,
): Promise<Map<SceneElement, string>> {
  const pictures = new Map<SceneElement, string>();
  for (const { elements, theme } of scenes) {
    for (const e of elements) {
      if (e.kind !== 'embed') continue;
      const size = { width: Math.ceil(e.w), height: Math.ceil(e.h), transparent: true };
      pictures.set(e, pngUri(await platform.screenshot(embedPage(e, brand, theme), size)));
    }
  }
  return pictures;
}

/** What drawing an element may need, already prepared. */
interface Resources {
  brand: Brand;
  files: DeckFiles;
  embeds: ReadonlyMap<SceneElement, string>;
  logo?: string;
  /** Of the logo and of the marks. */
  version: LogoVersion;
  isTitle: boolean;
}

function addElement(
  pptx: Pptx,
  slide: PptxSlide,
  e: SceneElement,
  name: string,
  { brand, files, embeds, logo, version, isTitle }: Resources,
): void {
  const { fonts } = brand;
  switch (e.kind) {
    case 'text':
      return addText(pptx, slide, e, name, fonts, isTitle);
    case 'path':
      return addPath(slide, e, name);
    case 'line':
      return addLine(pptx, slide, e, name);
    case 'table':
      return addTable(slide, e, name, fonts);
    case 'chart':
      return addChart(slide, e, name, fonts);
    case 'image': {
      const bytes = files.read(e.file);
      return addImage(pptx, slide, e, name, imageDataUri(bytes), imageSize(bytes));
    }
    case 'embed': {
      const data = embeds.get(e);
      if (data) slide.addImage({ data, ...areaOf(e), altText: e.alt, objectName: name });
      return;
    }
    case 'logo':
      if (logo) slide.addImage({ data: logo, ...areaOf(e), altText: brand.name, objectName: name });
      return;
    case 'mark': {
      const mark = brand.marks[e.name];
      const data = imageDataUri(mark[version].bytes);
      slide.addImage({ data, ...areaOf(e), altText: mark.alt, objectName: name });
      return;
    }
    case 'pageNumber':
      return setPageNumber(slide, e, fonts);
    case 'connection':
      // Written at the end, when the ids of the boxes are known.
      return;
  }
}
