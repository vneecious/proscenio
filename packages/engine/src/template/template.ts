/**
 * A template is a brand plus somebody's choices: how each card looks, named variants, cards of its own, limits, writing
 * guidelines and starting pages. It may extend another template and change only a part of it.
 */
import { z } from 'zod';
import { paletteNames, unknownPalette, type Brand } from '../brand/brand.js';
import type { SlideCard } from '../cards/card.js';
import type { CardRegistry } from '../cards/registry.js';
import { DataValidator } from '../cards/validate-data.js';
import { InputError, schemaError } from '../errors.js';
import type { OptionValues } from '../layout/context.js';

/** Options by card: { "table": { "header": "line" } }. */
export type Styles = Record<string, OptionValues>;
export const stylesSchema: z.ZodType<Styles> = z.record(
  z.string(),
  z.record(z.string(), z.union([z.string(), z.boolean()])),
);

const ID = /^[a-z0-9][a-z0-9-]*$/;
export const templateSchema = z.strictObject({
  id: z.string().regex(ID, 'use lowercase letters, numbers and hyphens'),
  name: z.string().min(1),
  version: z.string().default('1.0.0'),
  extends: z.string().optional().describe('Id of the template this one starts from'),
  brand: z.string().optional().describe('Id of the brand. Inherited when omitted'),
  palette: z.string().optional().describe('Palette of the brand, for decks that do not choose one'),
  styles: stylesSchema.default({}).describe('How each card looks'),
  cards: z
    .array(z.unknown())
    .default([])
    .describe('Cards that exist only in this template and the ones that extend it'),
  variants: z
    .record(
      z.string().regex(ID),
      z.strictObject({ card: z.string(), purpose: z.string().default(''), style: stylesSchema.default({}) }),
    )
    .default({})
    .describe('A slide with a look of its own and its own name'),
  limits: z
    .strictObject({
      slides: z.number().int().positive().optional(),
      titleLines: z.number().int().positive().optional(),
      requireSource: z
        .array(z.string())
        .optional()
        .describe('Slides that must say where the data comes from'),
      forbiddenWords: z.array(z.string().min(1)).optional(),
    })
    .default({})
    .describe('Going over a limit is a warning, or an error when the limit is locked'),
  locked: z
    .array(z.string())
    .default([])
    .describe('"brand", names of limits and ids of cards whose look cannot change'),
  guidelines: z.array(z.string()).default([]).describe('Writing rules for the AI that creates decks'),
  pages: z.array(z.record(z.string(), z.unknown())).optional().describe('Slides a new deck starts with'),
});

export type TemplateData = z.infer<typeof templateSchema>;
export type LimitName = keyof TemplateData['limits'];

export interface Template extends Omit<TemplateData, 'brand' | 'extends' | 'cards'> {
  brand: Brand;
  registry: CardRegistry;
  /** Every template this one builds on, oldest first, as "id@version". */
  lineage: string[];
}

/** Merges styles card by card, option by option. The last one wins. */
export function mergeStyles(...all: (Styles | undefined)[]): Styles {
  const merged: Styles = {};
  for (const styles of all)
    for (const [card, options] of Object.entries(styles ?? {}))
      merged[card] = { ...merged[card], ...options };
  return merged;
}

export function parseTemplate(input: unknown): TemplateData {
  const result = templateSchema.safeParse(input);
  if (!result.success) throw schemaError('invalid template', result.error.issues);
  return result.data;
}

/** The template used when nobody chose one. */
export const neutralTemplate = (brand: Brand, registry: CardRegistry): Template => ({
  id: 'neutral',
  name: 'Neutral',
  version: '1.0.0',
  styles: {},
  variants: {},
  limits: {},
  locked: [],
  guidelines: [],
  brand,
  registry,
  lineage: [],
});

/** Builds a template on top of another one, refusing whatever the base locked. */
export function createTemplate(input: unknown, base: Template, brand?: Brand): Template {
  const data = parseTemplate(input);
  const name = `template "${data.id}"`;
  for (const lock of base.locked) {
    const changes =
      lock === 'brand'
        ? brand !== undefined && brand !== base.brand
        : lock in data.styles || lock in data.limits;
    if (changes) throw new InputError(`${name}: "${lock}" is locked by "${base.id}"`);
  }
  const registry = (brand ? base.registry.withIcons(brand.icons) : base.registry).extend(data.cards);
  const validator = new DataValidator(registry);
  const used = brand ?? base.brand;
  // A palette belongs to its brand, so another brand does not inherit the choice.
  const palette = data.palette ?? (used.name === base.brand.name ? base.palette : undefined);
  if (palette !== undefined && !paletteNames(used).includes(palette))
    validator.problems.push({ target: 'palette', message: unknownPalette(palette, used) });
  validator.styles(data.styles, 'styles');
  for (const [id, variant] of Object.entries(data.variants)) {
    if (registry.find(id))
      validator.problems.push({ target: `variants.${id}`, message: 'has the id of a card. Choose another' });
    if (!registry.findSlide(variant.card))
      validator.problems.push({
        target: `variants.${id}`,
        message: `starts from "${variant.card}", which is not a slide`,
      });
    validator.styles(variant.style, `variants.${id}.style`);
  }
  if (validator.problems.length) throw new InputError(name, validator.problems);
  return {
    ...data,
    brand: used,
    palette,
    registry,
    lineage: [...base.lineage, `${data.id}@${data.version}`],
    styles: mergeStyles(base.styles, data.styles),
    variants: { ...base.variants, ...data.variants },
    limits: { ...base.limits, ...data.limits },
    locked: [...new Set([...base.locked, ...data.locked])],
    guidelines: [...base.guidelines, ...data.guidelines],
    pages: data.pages ?? base.pages,
  };
}

/** Finds the slide card behind a name, which may be a variant. */
export function resolveSlide(
  id: string,
  { registry, variants }: Template,
): { card: SlideCard; style: Styles } | null {
  const variant = Object.hasOwn(variants, id) ? variants[id] : undefined;
  const card = registry.findSlide(variant?.card ?? id);
  return card ? { card, style: variant?.style ?? {} } : null;
}
