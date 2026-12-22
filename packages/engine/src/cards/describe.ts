/** Explains the available cards to an AI: as compact text for a prompt, or as JSON Schema for a tool call. */
import { DEFAULT_PALETTE, paletteNames, type Brand } from '../brand/brand.js';
import type { ComponentCard, SlideCard } from './card.js';
import type { Field, Fields, Option, Options } from './fields.js';
import type { CardRegistry } from './registry.js';

export type JsonSchema = Record<string, unknown>;
const object = (properties: Record<string, unknown>, required: string[] = []): JsonSchema => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
  additionalProperties: false,
});

function fieldToSchema(field: Field, registry: CardRegistry): JsonSchema {
  const about = field.about ? { description: field.about } : {};
  switch (field.type) {
    case 'text':
      return { type: 'string', maxLength: field.max, ...about };
    case 'number':
    case 'integer':
      return {
        type: field.type,
        ...(field.min === undefined ? {} : { minimum: field.min }),
        ...(field.max === undefined ? {} : { maximum: field.max }),
        ...about,
      };
    case 'boolean':
      return { type: 'boolean', ...about };
    case 'choice':
      return { type: 'string', enum: field.of, ...about };
    case 'id':
      return { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$', ...about };
    case 'image':
      return {
        type: 'string',
        ...about,
        description: `${field.about ?? 'Image'} (path of a PNG or JPG file)`,
      };
    case 'icon':
      return { $ref: '#/$defs/icon' };
    case 'object':
      return { ...fieldsToSchema(field.fields, registry), ...about };
    case 'list':
      return {
        type: 'array',
        items: fieldToSchema(field.of, registry),
        minItems: field.min ?? 0,
        maxItems: field.max,
        ...about,
      };
    case 'component':
      return field.of === 'any'
        ? { anyOf: registry.components().map((c) => ({ $ref: `#/$defs/${c.id}-named` })), ...about }
        : { $ref: `#/$defs/${field.of}` };
  }
}

function fieldsToSchema(
  fields: Fields,
  registry: CardRegistry,
  extra: Record<string, unknown> = {},
  extraRequired: string[] = [],
): JsonSchema {
  const required = Object.entries(fields)
    .filter(([, f]) => f.required)
    .map(([name]) => name);
  const properties = Object.fromEntries(
    Object.entries(fields).map(([name, f]) => [name, fieldToSchema(f, registry)]),
  );
  return object({ ...extra, ...properties }, [...extraRequired, ...required]);
}

const optionsToSchema = (options: Options, registry: CardRegistry) => fieldsToSchema(options, registry);

function stylesSchema(registry: CardRegistry): JsonSchema {
  const withOptions = registry.all().filter((card) => card.options);
  return {
    ...object(
      Object.fromEntries(withOptions.map((card) => [card.id, optionsToSchema(card.options!, registry)])),
    ),
    description: 'Looks that differ from the template, as { cardId: { option: value } }',
  };
}

const purposeOf = (card: ComponentCard | SlideCard) =>
  [card.purpose, card.avoid && `Avoid: ${card.avoid}`].filter(Boolean).join(' ');

type Palettes = Pick<Brand, 'palettes'>;
const NO_PALETTES: Palettes = { palettes: {} };
const PALETTE_RULE = 'Colors of the whole deck. The ones that go with the first slide when omitted';

function palettesToText({ palettes }: Palettes): string {
  const purposes = Object.entries(palettes).map(
    ([name, { purpose }]) => `${name}: ${purpose ?? 'no purpose'}`,
  );
  return [`${DEFAULT_PALETTE}: the colors of the brand`, ...purposes].map((line) => `- ${line}`).join('\n');
}

/**
 * JSON Schema of a whole deck, for tool calls, structured outputs or an MCP server. The brand says which palettes
 * exist.
 */
export function deckJsonSchema(registry: CardRegistry, brand = NO_PALETTES): JsonSchema {
  const names = paletteNames(brand);
  const palette = names.length
    ? { palette: { type: 'string', enum: names, description: `${PALETTE_RULE}.\n${palettesToText(brand)}` } }
    : {};
  const defs: Record<string, JsonSchema> = {
    styles: stylesSchema(registry),
    icon: { type: 'string', enum: Object.keys(registry.icons), description: 'Name of an icon' },
  };
  for (const card of registry.components()) {
    const style = card.options ? { style: optionsToSchema(card.options, registry) } : {};
    defs[card.id] = { ...fieldsToSchema(card.props, registry, style), description: purposeOf(card) };
    defs[`${card.id}-named`] = {
      ...fieldsToSchema(card.props, registry, { card: { const: card.id }, ...style }, ['card']),
      description: purposeOf(card),
    };
  }
  const slides = registry.slides().map((card) => ({
    ...fieldsToSchema(
      card.props,
      registry,
      {
        id: {
          type: 'string',
          pattern: '^[a-z0-9][a-z0-9-]*$',
          description: 'Stable identifier, such as "target-audience"',
        },
        card: { const: card.id },
        theme: { type: 'string', enum: ['light', 'dark'] },
        notes: {
          type: 'string',
          description: 'Speaker notes, in plain text with line breaks. Never shown on the slide',
        },
        style: { $ref: '#/$defs/styles' },
      },
      ['id', 'card'],
    ),
    description: purposeOf(card),
  }));
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    ...object(
      {
        title: { type: 'string' },
        template: { type: 'string' },
        language: { type: 'string', description: 'BCP 47 tag, such as "en" or "pt-BR"' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        ...palette,
        styles: { $ref: '#/$defs/styles' },
        slides: { type: 'array', minItems: 1, items: { anyOf: slides } },
      },
      ['title', 'slides'],
    ),
    $defs: defs,
  };
}

function fieldToText(field: Field): string {
  switch (field.type) {
    case 'text':
      return `text ${field.max}`;
    case 'choice':
      return field.of.join('|');
    case 'list':
      return `[${field.min ?? 0}-${field.max} of ${fieldToText(field.of)}]`;
    case 'object':
      return `{ ${fieldsToText(field.fields)} }`;
    case 'component':
      return field.of === 'any' ? 'ANY COMPONENT with "card"' : `<${field.of}>`;
    default:
      return field.type;
  }
}
const fieldsToText = (fields: Fields): string =>
  Object.entries(fields)
    .map(([name, f]) => `${name}${f.required ? '' : '?'}: ${fieldToText(f)}${f.about ? ` (${f.about})` : ''}`)
    .join(', ');
const optionToText = (name: string, option: Option) =>
  `${name}: ${option.type === 'choice' ? option.of.join('|') : option.type} = ${String(option.default) || '""'}`;

/** The whole format in a few lines, for the instructions of an AI. */
export function describeCards(registry: CardRegistry, brand = NO_PALETTES): string {
  const describe = (card: ComponentCard | SlideCard) => {
    const lines = [`- ${card.id}: ${purposeOf(card)}`, `  { ${fieldsToText(card.props)} }`];
    if (card.options)
      lines.push(
        `  style: ${Object.entries(card.options)
          .map(([n, o]) => optionToText(n, o))
          .join('; ')}`,
      );
    for (const rule of card.rules ?? []) lines.push(`  rule: ${rule}`);
    return lines.join('\n');
  };
  const palettes = paletteNames(brand).length
    ? [`# Palettes\nThe optional "palette" of the deck. ${PALETTE_RULE}.\n${palettesToText(brand)}`]
    : [];
  return [
    'A field with "?" is optional. "text 60" is text of up to 60 characters. "<table>" is the data of that component.',
    `# Slides\n${registry.slides().map(describe).join('\n')}`,
    `# Components\n${registry.components().map(describe).join('\n')}`,
    ...palettes,
    `# Icons\n${Object.keys(registry.icons).join(', ')}`,
  ].join('\n\n');
}
