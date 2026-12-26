/** Checks a deck and lays it out. This is the gate: nothing is rendered while there are errors. */
import { inPalette, paletteNames, unknownPalette, type Brand } from '../brand/brand.js';
import type { Options } from '../cards/fields.js';
import { DataValidator } from '../cards/validate-data.js';
import type { Problem } from '../errors.js';
import { markAsDraft } from '../layout/draft.js';
import { PAGE, type Scene } from '../layout/scene.js';
import { layoutSlide, type SlideEnvironment } from '../layout/slide.js';
import type { OptionValues } from '../layout/context.js';
import { imageSize } from '../render/image.js';
import { mergeStyles, resolveSlide, type LimitName, type Template } from '../template/template.js';
import { TextMeasurer } from '../text/measure.js';
import { deckSchema, SLIDE_KEYS, type Deck, type Slide } from './deck.js';
import { walkData } from './walk.js';

const DEFAULT_TITLE_LINES = 2;

/** Reads the files a deck refers to, such as pictures. Throws when a file does not exist. */
export interface DeckFiles {
  read(path: string): Uint8Array;
}

export interface CheckResult {
  /** Must be fixed before the deck can be built. */
  errors: Problem[];
  /** Worth looking at, but do not stop anything. */
  warnings: Problem[];
  /** One scene per slide. Empty when there are errors. */
  scenes: Scene[];
  /** The brand in the palette of the deck. Whoever draws the scenes must use this one. */
  brand: Brand;
}

export function checkDeck(input: unknown, base: Template, files: DeckFiles): CheckResult {
  const parsed = deckSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((i) => ({
      target: i.path.map(String).join('.') || 'deck',
      message: i.message,
    }));
    return { errors, warnings: [], scenes: [], brand: base.brand };
  }
  const deck = parsed.data;
  const errors = findDataErrors(deck, base, files);
  if (errors.length) return { errors, warnings: [], scenes: [], brand: base.brand };

  const brand = inPalette(base.brand, paletteOf(deck, base, files));
  const template = { ...base, brand };
  const laidOut = deck.slides.map((slide) => layOut(slide, deck, template, files));
  errors.push(...laidOut.flatMap(({ problems }) => problems));
  const warnings: Problem[] = [];
  for (const { limit, ...problem } of findOverLimits(deck, template)) {
    (limit && template.locked.includes(limit) ? errors : warnings).push(problem);
  }
  if (errors.length) return { errors, warnings, scenes: [], brand };
  const scenes = laidOut.map(({ scene }) => scene);
  if (deck.status !== 'draft') return { errors, warnings, scenes, brand };
  const text = new TextMeasurer(brand.metrics);
  const language = deck.language ?? brand.language;
  return { errors, warnings, scenes: scenes.map((scene) => markAsDraft(scene, language, text)), brand };
}

/** The choice of the deck wins, then the one of the template, then the one of the page that opens the deck. */
function paletteOf(deck: Deck, template: Template, files: DeckFiles): string | undefined {
  const chosen = deck.palette ?? template.palette;
  if (chosen !== undefined || !paletteNames(template.brand).length) return chosen;
  const { scene } = layOut(deck.slides[0], deck, template, files);
  const { openings } = template.brand;
  return Object.hasOwn(openings, scene.background) ? openings[scene.background].palette : undefined;
}

function findDataErrors(deck: Deck, template: Template, files: DeckFiles): Problem[] {
  const { registry, variants, locked } = template;
  const validator = new DataValidator(registry);
  const report = (target: string, message: string) => validator.problems.push({ target, message });
  const refuseLocked = (cardId: string, target: string) => {
    if (locked.includes(cardId)) report(target, `changes the look of "${cardId}", which the template locked`);
  };
  if (deck.palette !== undefined && !paletteNames(template.brand).includes(deck.palette))
    report('palette', unknownPalette(deck.palette, template.brand));
  validator.styles(deck.styles, 'styles');
  for (const id of Object.keys(deck.styles ?? {})) refuseLocked(id, `styles.${id}`);

  const seen = new Set<string>();
  for (const slide of deck.slides) {
    if (seen.has(slide.id)) report(slide.id, 'repeats the id of another slide');
    seen.add(slide.id);
    const found = resolveSlide(slide.card, template);
    if (!found) {
      const names = [...Object.keys(variants), ...registry.slides().map((card) => card.id)];
      report(slide.id, `asks for the slide "${slide.card}", which does not exist. Use: ${names.join(', ')}`);
      continue;
    }
    validator.styles(slide.style, `${slide.id}/style`);
    for (const id of Object.keys(slide.style ?? {})) refuseLocked(id, `${slide.id}/style.${id}`);
    const before = validator.problems.length;
    validator.fields(slide, found.card.props, slide.id, SLIDE_KEYS, '/');
    if (validator.problems.length > before) continue;
    walkData(
      slide,
      found.card.props,
      registry,
      {
        component: (id, data, path) => data.style !== undefined && refuseLocked(id, path),
        value: (value, field, path) => {
          if (field.type !== 'image') return;
          try {
            imageSize(files.read(value as string));
          } catch (error) {
            report(path, `cannot use the image "${String(value)}": ${(error as Error).message}`);
          }
        },
      },
      `${slide.id}/`,
    );
  }
  return validator.problems;
}

const defaultsOf = (options: Options = {}): OptionValues =>
  Object.fromEntries(Object.entries(options).map(([name, option]) => [name, option.default]));

function layOut(slide: Slide, deck: Deck, template: Template, files: DeckFiles) {
  const { brand, registry } = template;
  const { card, style } = resolveSlide(slide.card, template)!;
  const styles = mergeStyles(template.styles, deck.styles, style, slide.style);
  const environment: SlideEnvironment = {
    brand,
    registry,
    theme: brand.themes[slide.theme ?? deck.theme ?? brand.mode],
    sizes: brand.sizes,
    text: new TextMeasurer(brand.metrics),
    language: deck.language ?? brand.language,
    imageSize: (file) => imageSize(files.read(file)),
    optionsOf: (id, preset, own) => ({
      ...defaultsOf(registry.find(id)?.options),
      ...preset,
      ...styles[id],
      ...own,
    }),
  };
  return layoutSlide(slide, card, environment);
}

interface LimitProblem extends Problem {
  limit?: LimitName;
}

function* findOverLimits(deck: Deck, template: Template): Generator<LimitProblem> {
  const { limits, registry, brand } = template;
  if (limits.slides && deck.slides.length > limits.slides)
    yield {
      limit: 'slides',
      target: 'deck',
      message: `has ${deck.slides.length} slides and the template allows ${limits.slides}`,
    };
  const measurer = new TextMeasurer(brand.metrics);
  const maxLines = limits.titleLines ?? DEFAULT_TITLE_LINES;
  const forbidden = (limits.forbiddenWords ?? []).map((word) => ({
    word,
    pattern: new RegExp(`(^|[^\\p{L}])${escapeRegExp(word)}(?![\\p{L}])`, 'iu'),
  }));

  for (const slide of deck.slides) {
    const { card } = resolveSlide(slide.card, template)!;
    if (card.frame && typeof slide.title === 'string') {
      const lines = measurer.lineCount(slide.title, brand.sizes.title, 600, PAGE.width - 144, 'heading');
      if (lines > maxLines)
        yield {
          limit: 'titleLines',
          target: `${slide.id}/title`,
          message: `takes ${lines} lines and the limit is ${maxLines}`,
        };
    }
    if (limits.requireSource?.includes(card.id) && !slide.source)
      yield {
        limit: 'requireSource',
        target: slide.id,
        message: 'does not say where the data comes from. Fill in "source"',
      };

    const problems: LimitProblem[] = [];
    walkData(
      slide,
      card.props,
      registry,
      {
        component: (_, data, path) => {
          for (const list of Object.values(data)) {
            if (!Array.isArray(list)) continue;
            const highlights = list.filter(
              (item: unknown) => (item as { highlight?: boolean } | null)?.highlight === true,
            ).length;
            if (highlights > 1)
              problems.push({
                target: path,
                message: 'highlights more than one item, so none of them stands out',
              });
          }
        },
        value: (value, _, path) => {
          if (typeof value !== 'string') return;
          const found = forbidden.find(({ pattern }) => pattern.test(value));
          if (found)
            problems.push({
              limit: 'forbiddenWords',
              target: path,
              message: `uses "${found.word}", which the template avoids`,
            });
        },
      },
      `${slide.id}/`,
    );
    yield* problems;
  }
}
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
