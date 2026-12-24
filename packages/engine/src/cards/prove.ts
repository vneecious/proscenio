/**
 * Proof of a card: lays it out with its example and with data at both ends of what it accepts, looking for text that
 * does not fit, elements outside the page and boxes on top of each other. Whoever writes a card runs it before sharing.
 */
import type { BrandLogo } from '../brand/brand.js';
import type { DeckFiles } from '../deck/check.js';
import { checkDeck } from '../deck/check.js';
import type { Problem } from '../errors.js';
import { PAGE, type Rect, type Scene, type TextElement } from '../layout/scene.js';
import type { Template } from '../template/template.js';
import { TextMeasurer } from '../text/measure.js';
import type { ComponentCard, SlideCard } from './card.js';
import type { Field, Fields } from './fields.js';

/**
 * - `example`: the example of the card;
 * - `smallest`: the fewest items, with short text;
 * - `typical`: a few items, with the text a person usually writes;
 * - `crowded`: as many items as allowed, with short text;
 * - `everything`: every field at its limit. It may not fit, as long as the engine says why.
 */
export type ProofCase = 'example' | 'smallest' | 'typical' | 'crowded' | 'everything';
export interface CardProof {
  card: string;
  case: ProofCase;
  /** The slide that was laid out, to look at it or to repeat the case. */
  slide: Record<string, unknown>;
  problems: Problem[];
  /** False for the case that may fail. */
  required: boolean;
}

const WORDS =
  'paper lamp warm light balcony night market shape folded natural simple quiet evening garden window'.split(
    ' ',
  );

/** How much of each limit a case uses: 0 is the minimum, 1 is the maximum. */
interface Fill {
  text: number;
  items: number;
  /** Optional fields to fill in: none, only text, or all of them. */
  optional: 'none' | 'text' | 'all';
}
const FILLS: Record<Exclude<ProofCase, 'example'>, Fill> = {
  smallest: { text: 0, items: 0, optional: 'none' },
  typical: { text: 0.35, items: 0.35, optional: 'text' },
  crowded: { text: 0.2, items: 1, optional: 'none' },
  everything: { text: 1, items: 1, optional: 'all' },
};

function sampleText(max: number, amount: number, seed: number): string {
  const length = Math.max(Math.min(max, 6), Math.floor(max * amount));
  let text = '';
  for (let i = seed; ; i++) {
    const next = text ? `${text} ${WORDS[i % WORDS.length]}` : WORDS[i % WORDS.length];
    if (next.length > length) return text || next.slice(0, length);
    text = next;
  }
}

function sampleFields(fields: Fields, fill: Fill, template: Template, seed = 0): Record<string, unknown> {
  const isFilled = (field: Field) =>
    field.required === true || fill.optional === 'all' || (fill.optional === 'text' && field.type === 'text');
  const entries = Object.entries(fields).filter(([, field]) => isFilled(field));
  return Object.fromEntries(
    entries.map(([name, field], i) => [name, sampleField(field, fill, template, seed + i)]),
  );
}

function sampleField(field: Field, fill: Fill, template: Template, seed: number): unknown {
  switch (field.type) {
    case 'text':
      return sampleText(field.max, fill.text, seed);
    case 'number':
    case 'integer':
      return Math.max(field.min ?? 1, 1);
    case 'boolean':
      return false;
    case 'choice':
      return field.of[0];
    case 'id':
      return `item-${seed}`;
    case 'image':
      return PROOF_IMAGE;
    case 'icon':
      return Object.keys(template.registry.icons)[seed % Object.keys(template.registry.icons).length];
    case 'object':
      return sampleFields(field.fields, fill, template, seed);
    case 'list': {
      const min = field.min ?? 0;
      const count = Math.max(1, Math.round(min + (field.max - min) * fill.items));
      return Array.from({ length: count }, (_, i) => sampleField(field.of, fill, template, seed + i));
    }
    case 'component': {
      const id = field.of === 'any' ? 'prose' : field.of;
      const card = template.registry.findComponent(id)!;
      return { ...(field.of === 'any' ? { card: id } : {}), ...sampleComponent(card, fill, template, seed) };
    }
  }
}

/** Data whose parts depend on each other, such as a chart or a tree, starts from the example of the card. */
function sampleComponent(
  card: ComponentCard,
  fill: Fill,
  template: Template,
  seed: number,
): Record<string, unknown> {
  return card.body.type === 'draw'
    ? structuredClone(card.example)
    : sampleFields(card.props, fill, template, seed);
}

export const PROOF_IMAGE = 'example.png';
/** A 160 x 90 picture described only by its header, which is all the layout reads. */
const proofFiles: DeckFiles = {
  read: () => {
    const bytes = new Uint8Array(33);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    bytes[19] = 160;
    bytes[23] = 90;
    return bytes;
  },
};

/** A slide that shows a card. Components go inside a composition. */
function slideFor(card: SlideCard | ComponentCard, data: Record<string, unknown>): Record<string, unknown> {
  if (card.kind === 'slide') return { id: 'proof', card: card.id, ...data };
  return {
    id: 'proof',
    card: 'composition',
    title: card.name,
    areas: [{ blocks: [{ card: card.id, ...data }] }],
  };
}

export function proveCard(card: SlideCard | ComponentCard, template: Template): CardProof[] {
  const samples = Object.entries(FILLS).map(([name, fill]) => {
    const data =
      card.kind === 'component'
        ? sampleComponent(card, fill, template, 0)
        : sampleFields(card.props, fill, template);
    return [name as ProofCase, data] as const;
  });
  const measurer = new TextMeasurer(template.brand.metrics);
  return [['example', card.example] as const, ...samples].map(([name, data]) => {
    const slide = slideFor(card, data);
    const { errors, scenes } = checkDeck({ title: card.name, slides: [slide] }, template, proofFiles);
    return {
      card: card.id,
      case: name,
      slide,
      problems: [
        ...errors,
        ...scenes.flatMap((scene) => geometryProblems(scene, measurer, template.brand.logo)),
      ],
      required: name !== 'everything',
    };
  });
}

/** Where the letters are, which may be only a part of the box that holds them. */
function inkArea({ x, y, w, h, pad, valign, paragraphs }: TextElement, measurer: TextMeasurer): Rect {
  const [top, right, bottom, left] = pad;
  const height = measurer.height(paragraphs, w - left - right);
  const free = h - top - bottom - height;
  const offset = valign === 'middle' ? free / 2 : valign === 'bottom' ? free : 0;
  return { x: x + left, y: y + top + offset, w: w - left - right, h: height };
}

/** Elements out of the page, text on top of text, and text closer to the logo than the brand allows. */
export function geometryProblems(scene: Scene, measurer: TextMeasurer, logo: BrandLogo | null): Problem[] {
  const problems: Problem[] = [];
  const texts = scene.elements
    .filter((e): e is TextElement => e.kind === 'text' && e.paragraphs.length > 0)
    .map((e) => ({ target: e.target ?? scene.id, area: inkArea(e, measurer) }));
  const logos = scene.elements.flatMap((e): Rect[] =>
    e.kind === 'logo' ? [freeSpaceAround(e, logo)] : e.kind === 'mark' ? [e] : [],
  );
  for (const { target, area } of texts) {
    if (area.x < 0 || area.y < 0 || area.x + area.w > PAGE.width + 1 || area.y + area.h > PAGE.height + 1)
      problems.push({ target, message: 'goes out of the page' });
    const over = texts.find((other) => other.area !== area && overlaps(area, other.area));
    if (over) problems.push({ target, message: `is on top of "${over.target}"` });
    if (logos.some((space) => overlaps(area, space)))
      problems.push({ target, message: 'invades the free space around the logo' });
  }
  return problems;
}
/** The brand gives the free space for the logo of the cover. A smaller logo needs proportionally less. */
function freeSpaceAround({ x, y, w, h }: Rect, logo: BrandLogo | null): Rect {
  const space = logo ? (logo.clearance * h) / logo.coverHeight : 0;
  return { x: x - space, y: y - space, w: w + 2 * space, h: h + 2 * space };
}
const overlaps = (a: Rect, b: Rect): boolean => {
  const horizontal = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const vertical = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return horizontal > 2 && vertical > 2;
};
