/** The engine: checks a deck, draws it in each format and explains the cards. It never calls an AI. */
import { neutralBrand } from './brand/brand.js';
import { CardRegistry } from './cards/registry.js';
import { checkDeck, type CheckResult, type DeckFiles } from './deck/check.js';
import type { Deck } from './deck/deck.js';
import type { Problem } from './errors.js';
import { builtInCards } from './generated/cards.js';
import type { Scene } from './layout/scene.js';
import type { Artist, Platform } from './platform.js';
import { browserArtist } from './render/browser.js';
import { toBytes } from './render/bytes.js';
import { renderHtml, type HtmlMode } from './render/html.js';
import { renderPptx } from './render/pptx/index.js';
import { neutralTemplate, type Template } from './template/template.js';

export type OutputFormat = 'html' | 'presenter' | 'review' | 'pdf' | 'pptx';
export const OUTPUT_FORMATS: readonly OutputFormat[] = ['html', 'presenter', 'review', 'pdf', 'pptx'];

export interface BuildResult {
  errors: Problem[];
  warnings: Problem[];
  /** Empty when there are errors. */
  outputs: Partial<Record<OutputFormat, Uint8Array>>;
}
export interface BuildOptions {
  template?: Template;
  files?: DeckFiles;
  /** Every one when omitted, except the presenter version of a deck without notes. */
  formats?: readonly OutputFormat[];
}

const usefulFormats = ({ slides }: Deck): readonly OutputFormat[] =>
  slides.some((slide) => slide.notes)
    ? OUTPUT_FORMATS
    : OUTPUT_FORMATS.filter((name) => name !== 'presenter');

const noFiles: DeckFiles = {
  read: (path) => {
    throw new Error(`the file "${path}" is not available`);
  },
};
let builtIn: CardRegistry | undefined;
/** The cards that ship with the engine. */
export const builtInRegistry = (): CardRegistry => (builtIn ??= CardRegistry.create(builtInCards));
/** The template every other one starts from: no brand of anybody, only the built-in cards. */
export const baseTemplate = (): Template => neutralTemplate(neutralBrand(), builtInRegistry());

export const check = (
  deck: unknown,
  { template = baseTemplate(), files = noFiles }: BuildOptions = {},
): CheckResult => checkDeck(deck, template, files);

/** Builds the formats asked for. With errors, it builds nothing and says what must be fixed. */
export async function build(
  input: unknown,
  drawer: Platform | Artist,
  options: BuildOptions = {},
): Promise<BuildResult> {
  const { template = baseTemplate(), files = noFiles } = options;
  const { errors, warnings, scenes, brand } = checkDeck(input, template, files);
  if (errors.length) return { errors, warnings, outputs: {} };
  const deck = input as Deck;
  const formats = options.formats ?? usefulFormats(deck);
  const artist = 'drawPdf' in drawer ? drawer : browserArtist(drawer);
  if (formats.includes('pdf') || formats.includes('pptx')) errors.push(...findUndrawable(scenes, artist));
  if (errors.length) return { errors, warnings, outputs: {} };
  const drawing = { deck, scenes, brand, files };
  const html = (mode: HtmlMode) => renderHtml({ ...drawing, mode });

  const overflowing = await artist.findOverflow(drawing);
  warnings.push(
    ...overflowing.map((target) => ({ target, message: 'the text goes out of its box on the screen' })),
  );

  const outputs: BuildResult['outputs'] = {};
  if (formats.includes('html')) outputs.html = toBytes(html('present'));
  if (formats.includes('presenter')) outputs.presenter = toBytes(html('presenter'));
  if (formats.includes('review')) outputs.review = toBytes(html('review'));
  if (formats.includes('pdf')) outputs.pdf = await artist.drawPdf(drawing);
  if (formats.includes('pptx')) outputs.pptx = await renderPptx({ ...drawing, artist });
  return { errors, warnings, outputs };
}

/** Embeds that would be missing from the file. */
const findUndrawable = (scenes: readonly Scene[], { embedFormats }: Artist): Problem[] =>
  scenes.flatMap(({ id, elements }) =>
    elements.flatMap((e) =>
      e.kind === 'embed' && !embedFormats.includes(e.format)
        ? [
            {
              target: e.target ?? id,
              message: `is ${e.format.toUpperCase()}, which this program cannot draw. Make it as ${embedFormats.join(' or ').toUpperCase()}`,
            },
          ]
        : [],
    ),
  );
