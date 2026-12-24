/**
 * Finishes the file PptxGenJS writes: glued connectors, theme colors, unique shape ids, real title positions and the
 * parts it declares but never creates.
 */
import type JSZip from 'jszip';
import type { Theme } from '../../brand/brand.js';
import { textOn } from '../../brand/colors.js';
import type { ConnectionElement, Scene, SceneElement, TextElement } from '../../layout/scene.js';
import { escape } from '../markup.js';
import { connectorXml, type Glued } from './connectors.js';
import { emu, hex } from './units.js';

const FIRST_CONNECTOR_ID = 1000;
const CHEVRON_POINT = 24;

/** Colors of the Office theme, by the names Office gives them. */
const themeColors = (t: Theme): Record<string, string> => ({
  dk1: t.text,
  lt1: t.background[1],
  dk2: t.muted,
  lt2: t.box,
  accent1: t.accent,
  accent2: t.neutral,
  accent3: t.border,
  accent4: t.accentText,
  accent5: t.tableHeader,
  accent6: t.onAccent,
});
/** Slides refer to text and background colors by another name. */
const SCHEME_NAMES: Record<string, string> = { dk1: 'tx1', lt1: 'bg1', dk2: 'tx2', lt2: 'bg2' };

export interface PostProcessInput {
  scenes: readonly Scene[];
  language: string;
  /** Elements by the name each one received when it was added, per slide. */
  elementsByName: readonly ReadonlyMap<string, SceneElement>[];
}

export async function postProcess(
  zip: JSZip,
  { scenes, language, elementsByName }: PostProcessInput,
): Promise<void> {
  const theme = (scenes.find((scene) => scene.background === 'plain') ?? scenes[0]).theme;
  const colors = themeColors(theme);
  const useScheme = createSchemeReplacer(colors);
  const edit = async (path: string, change: (xml: string) => string) => {
    const file = zip.file(path);
    if (file) zip.file(path, change(await file.async('string')));
  };
  await edit('[Content_Types].xml', (xml) =>
    xml.replace(/<Override PartName="\/([^"]+)"[^>]*\/>/g, (declaration, part: string) =>
      zip.file(part) ? declaration : '',
    ),
  );
  for (const path of Object.keys(zip.files)) {
    if (/^ppt\/charts\/chart\d+\.xml$/.test(path)) await edit(path, paintStackedLabels);
    const slide = /^ppt\/slides\/slide(\d+)\.xml$/.exec(path);
    if (slide) {
      const index = Number(slide[1]) - 1;
      await edit(path, (xml) => useScheme(finishSlide(xml, scenes[index], elementsByName[index], language)));
    } else if (/^ppt\/theme\/theme\d+\.xml$/.test(path))
      await edit(path, (xml) => setThemeColors(xml, colors));
    else if (/^ppt\/notesSlides\/[^/]+\.xml$/.test(path)) await edit(path, splitParagraphs);
    else if (/^ppt\/slide(Layouts|Masters)\/[^/]+\.xml$/.test(path)) await edit(path, useScheme);
  }
}

/** In a stacked chart the labels are over the parts, and PptxGenJS has a single color for all of them. */
function paintStackedLabels(xml: string): string {
  if (!xml.includes('<c:grouping val="stacked"/>')) return xml;
  return xml.replace(/<c:ser>.*?<\/c:ser>/gs, (series) => {
    const fill = /<c:spPr>.*?<a:srgbClr val="([0-9A-F]{6})"/is.exec(series)?.[1];
    if (!fill) return series;
    return series.replace(/<c:dLbls>.*?<\/c:dLbls>/s, (labels) =>
      labels.replace(/<a:srgbClr val="[0-9A-F]{6}"/gi, `<a:srgbClr val="${hex(textOn(`#${fill}`))}"`),
    );
  });
}

/** PptxGenJS writes notes as a single paragraph, where PowerPoint does not break lines. */
const splitParagraphs = (xml: string): string =>
  xml.replace(/<a:r>(<a:rPr[^>]*\/>)<a:t>([^<]*)<\/a:t><\/a:r>/g, (_, format: string, text: string) =>
    text
      .split(/\r?\n/)
      .map((line) => `<a:r>${format}<a:t>${line}</a:t></a:r>`)
      .join('</a:p><a:p>'),
  );

function setThemeColors(xml: string, colors: Record<string, string>): string {
  return Object.entries(colors).reduce(
    (result, [name, color]) =>
      result.replace(
        new RegExp(`<a:${name}>.*?</a:${name}>`, 's'),
        `<a:${name}><a:srgbClr val="${hex(color)}"/></a:${name}>`,
      ),
    xml,
  );
}

/** Replaces fixed colors by theme colors, so that changing the theme in PowerPoint changes the whole file. */
function createSchemeReplacer(colors: Record<string, string>): (xml: string) => string {
  const names = new Map<string, string>();
  for (const [name, color] of Object.entries(colors))
    if (!names.has(hex(color))) names.set(hex(color), SCHEME_NAMES[name] ?? name);
  return (xml) =>
    xml.replace(/<a:srgbClr val="([0-9A-Fa-f]{6})"\s*(?:\/>|><\/a:srgbClr>)/g, (fixed, color: string) => {
      const name = names.get(color.toUpperCase());
      return name ? `<a:schemeClr val="${name}"/>` : fixed;
    });
}

function finishSlide(
  xml: string,
  scene: Scene,
  elements: ReadonlyMap<string, SceneElement>,
  language: string,
): string {
  const boxes = new Map<string, Glued>();
  let nextId = 0;
  // PptxGenJS repeats ids when a slide has a table, so every shape gets a new one.
  const numbered = roundPictures(dropEmptyTitle(xml), elements).replace(
    /<p:cNvPr id="\d+" name="([^"]*)"/g,
    (_, rawName: string) => {
      const shapeId = ++nextId;
      const name = unescapeName(rawName);
      const element = elements.get(name);
      if (element?.kind === 'text' && element.id)
        boxes.set(element.id, { box: element, isEllipse: element.ellipse ?? false, shapeId });
      return `<p:cNvPr id="${shapeId}" name="${escape(displayName(name))}"`;
    },
  );
  const connectors = scene.elements
    .filter((e): e is ConnectionElement => e.kind === 'connection')
    .flatMap((e, i) => {
      const [from, to] = [boxes.get(e.from), boxes.get(e.to)];
      return from && to ? [connectorXml(e, from, to, FIRST_CONNECTOR_ID + i, `Connector ${i + 1}`)] : [];
    })
    .join('');
  return (
    sharpenChevrons(placeTitle(numbered, scene))
      // Connectors go first, so that they stay behind the boxes.
      .replace('</p:grpSpPr>', `</p:grpSpPr>${connectors}`)
      .replace(/lang="en-US"/g, `lang="${escape(language)}"`)
  );
}

const unescapeName = (name: string): string => name.replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** PptxGenJS only knows square pictures and circles. */
const roundPictures = (xml: string, elements: ReadonlyMap<string, SceneElement>): string =>
  xml.replace(/<p:pic>.*?<\/p:pic>/gs, (picture) => {
    const element = elements.get(unescapeName(/<p:cNvPr id="\d+" name="([^"]*)"/.exec(picture)?.[1] ?? ''));
    if (element?.kind !== 'image' || !element.radius) return picture;
    const adjust = Math.round((element.radius * 100_000) / Math.min(element.w, element.h));
    return picture.replace(
      /<a:prstGeom prst="rect">.*?<\/a:prstGeom>/s,
      `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adjust}"/></a:avLst></a:prstGeom>`,
    );
  });

/** "approval/flow.steps.2 #7" becomes "flow.steps.2", which is what people see in the selection pane. */
const displayName = (name: string): string => name.replace(/ #\d+$/, '').replace(/^[^/]*\//, '') || 'Shape';

/**
 * The text that names the slide in PowerPoint's outline and for a screen reader. When the card names none, it is the
 * largest loose text. A slide with no text has no title.
 */
export function titleOf(scene: Scene): TextElement | undefined {
  const texts = scene.elements.filter((e): e is TextElement => e.kind === 'text' && e.paragraphs.length > 0);
  const named = texts.find((e) => e.role === 'title');
  if (named) return named;
  const sizeOf = (e: TextElement) => Math.max(...e.paragraphs.map((p) => p.size));
  return texts
    .filter((e) => !e.fill && !e.border && !e.paragraphs.some((p) => p.bullet ?? p.mono))
    .reduce<TextElement | undefined>((best, e) => (best && sizeOf(best) >= sizeOf(e) ? best : e), undefined);
}

/** PptxGenJS puts the empty title of the master in a slide without one, and PowerPoint shows "Click to add title". */
const dropEmptyTitle = (xml: string): string =>
  xml.replace(/<p:sp>(?:(?!<\/p:sp>).)*?<\/p:sp>/gs, (shape) =>
    shape.includes('type="title"') && !shape.includes('<a:t>') ? '' : shape,
  );

/** PptxGenJS ignores the position of a title that uses a placeholder. */
function placeTitle(xml: string, scene: Scene): string {
  const title = titleOf(scene);
  if (!title) return xml;
  const transform = `<a:off x="${emu(title.x)}" y="${emu(title.y)}"/><a:ext cx="${emu(title.w)}" cy="${emu(title.h)}"/>`;
  return xml.replace(/<p:sp>(?:(?!<\/p:sp>).)*?type="title".*?<\/p:sp>/s, (shape) =>
    shape.replace(/name="[^"]*"/, 'name="Title"').replace(/<a:off [^>]*\/>\s*<a:ext [^>]*\/>/, transform),
  );
}

/** Gives the point of every chevron the same length, whatever the size of the shape. */
const sharpenChevrons = (xml: string): string =>
  xml.replace(
    /<a:ext cx="(\d+)" cy="(\d+)"\/>(\s*<\/a:xfrm>\s*<a:prstGeom prst="homePlate">)\s*<a:avLst>\s*<\/a:avLst>/g,
    (_, w: string, h: string, between: string) => {
      const adjust = Math.round((emu(CHEVRON_POINT) * 100_000) / Math.min(Number(w), Number(h)));
      return `<a:ext cx="${w}" cy="${h}"/>${between}<a:avLst><a:gd name="adj" fmla="val ${adjust}"/></a:avLst>`;
    },
  );
