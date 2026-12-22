/**
 * Fields: the small vocabulary cards use to say what they receive. A field describes itself well enough to validate
 * data, to explain the format to an AI and to generate JSON Schema for tool calls.
 */
import { z } from 'zod';

interface FieldBase {
  /** What to write here. Read by people and by AI. */
  about?: string;
  required?: boolean;
}
export interface TextField extends FieldBase {
  type: 'text';
  max: number;
  multiline?: boolean;
}
export interface NumberField extends FieldBase {
  type: 'number' | 'integer';
  min?: number;
  max?: number;
}
export interface BooleanField extends FieldBase {
  type: 'boolean';
}
export interface ChoiceField extends FieldBase {
  type: 'choice';
  of: string[];
}
/** Stable identifier of an item, unique inside its list. */
export interface IdField extends FieldBase {
  type: 'id';
}
/** Name of an icon, built-in or of the brand. */
export interface IconField extends FieldBase {
  type: 'icon';
}
/** Path of a PNG or JPG file. */
export interface ImageField extends FieldBase {
  type: 'image';
}
export interface ListField extends FieldBase {
  type: 'list';
  of: Field;
  min?: number;
  max: number;
}
export interface ObjectField extends FieldBase {
  type: 'object';
  fields: Fields;
}
/** Data of another card: one specific component, or "any", in which case the data names it in "card". */
export interface ComponentField extends FieldBase {
  type: 'component';
  of: string;
}

export type Field =
  | TextField
  | NumberField
  | BooleanField
  | ChoiceField
  | IdField
  | ImageField
  | IconField
  | ListField
  | ObjectField
  | ComponentField;
export type Fields = Record<string, Field>;

/** An option changes how a component looks, never what it says. It always has a default. */
export type Option = (BooleanField | ChoiceField | TextField) & { default: string | boolean };
export type Options = Record<string, Option>;

const base = { about: z.string().optional(), required: z.boolean().optional() };
const size = z.number().int().min(0);

export const fieldSchema: z.ZodType<Field> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('text'), max: size, multiline: z.boolean().optional(), ...base }),
    z.strictObject({
      type: z.literal(['number', 'integer']),
      min: z.number().optional(),
      max: z.number().optional(),
      ...base,
    }),
    z.strictObject({ type: z.literal('boolean'), ...base }),
    z.strictObject({ type: z.literal('choice'), of: z.array(z.string()).min(2), ...base }),
    z.strictObject({ type: z.literal('id'), ...base }),
    z.strictObject({ type: z.literal('image'), ...base }),
    z.strictObject({ type: z.literal('icon'), ...base }),
    z.strictObject({ type: z.literal('list'), of: fieldSchema, min: size.optional(), max: size, ...base }),
    z.strictObject({ type: z.literal('object'), fields: fieldsSchema, ...base }),
    z.strictObject({ type: z.literal('component'), of: z.string(), ...base }),
  ]),
);

const PROP_NAME = /^[a-z][a-zA-Z0-9]*$/;
export const fieldsSchema: z.ZodType<Fields> = z.record(
  z.string().regex(PROP_NAME, 'field names are camelCase'),
  z.lazy(() => fieldSchema),
);

export const optionsSchema: z.ZodType<Options> = z.record(
  z.string().regex(PROP_NAME, 'option names are camelCase'),
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('boolean'), default: z.boolean(), about: z.string() }),
    z.strictObject({
      type: z.literal('choice'),
      of: z.array(z.string()).min(2),
      default: z.string(),
      about: z.string(),
    }),
    z.strictObject({ type: z.literal('text'), max: size, default: z.string(), about: z.string() }),
  ]),
);
