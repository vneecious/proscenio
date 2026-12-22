/** Checks deck data against the fields of the cards, with messages an AI can act on. */
import type { Problem } from '../errors.js';
import { stripMarkup } from '../text/measure.js';
import { itemKey } from './expression.js';
import type { Field, Fields, Options } from './fields.js';
import type { CardRegistry } from './registry.js';

const ID = /^[a-z0-9][a-z0-9-]*$/;
type Data = Record<string, unknown>;
export const isData = (v: unknown): v is Data => typeof v === 'object' && v !== null && !Array.isArray(v);
const nameOf = (v: unknown) =>
  Array.isArray(v) ? 'a list' : v === null ? 'null' : isData(v) ? 'an object' : typeof v;

export class DataValidator {
  readonly problems: Problem[] = [];
  constructor(private readonly registry: CardRegistry) {}

  private report(target: string, message: string): void {
    this.problems.push({ target, message });
  }

  /** Validates an object with known fields. `extra` lists other keys that are handled elsewhere. */
  fields(
    data: unknown,
    fields: Fields,
    target: string,
    extra: readonly string[] = [],
    separator = '.',
  ): void {
    if (!isData(data)) return this.report(target, `must be an object, not ${nameOf(data)}`);
    for (const [name, field] of Object.entries(fields)) {
      if (data[name] !== undefined) this.field(data[name], field, `${target}${separator}${name}`);
      else if (field.required) this.report(target, `needs the field "${name}"`);
    }
    for (const key of Object.keys(data)) {
      if (Object.hasOwn(fields, key) || extra.includes(key)) continue;
      this.report(
        target,
        `has no field "${key}". It accepts: ${[...Object.keys(fields), ...extra].join(', ')}`,
      );
    }
  }

  options(data: unknown, options: Options, target: string): void {
    if (!isData(data)) return this.report(target, `must be an object, not ${nameOf(data)}`);
    this.fields(data, options, target);
  }

  /** Styles are always { cardId: { option: value } }. */
  styles(data: unknown, target: string): void {
    if (data === undefined) return;
    if (!isData(data)) return this.report(target, 'must be an object of options by card');
    for (const [id, options] of Object.entries(data)) {
      const card = this.registry.find(id);
      if (card?.options) this.options(options, card.options, `${target}.${id}`);
      else this.report(`${target}.${id}`, card ? 'has no options' : 'is not a card');
    }
  }

  private field(value: unknown, field: Field, target: string): void {
    switch (field.type) {
      case 'text':
        return this.text(value, field.max, field.multiline ?? false, target);
      case 'number':
      case 'integer':
        return this.number(value, field, target);
      case 'boolean':
        if (typeof value !== 'boolean') this.report(target, 'must be true or false');
        return;
      case 'choice':
        if (!field.of.includes(value as string))
          this.report(target, `does not accept ${JSON.stringify(value)}. Use: ${field.of.join(', ')}`);
        return;
      case 'id':
        if (typeof value !== 'string' || !ID.test(value))
          this.report(target, 'must have only lowercase letters, numbers and hyphens');
        return;
      case 'image':
        if (typeof value !== 'string' || !/\.(png|jpe?g)$/i.test(value))
          this.report(target, 'must be the path of a PNG or JPG file');
        return;
      case 'icon':
        return this.icon(value, target);
      case 'object':
        return this.fields(value, field.fields, target);
      case 'list':
        return this.list(value, field, target);
      case 'component':
        return this.component(value, field.of, target);
    }
  }

  /** A brand may have hundreds of icons, so the message names only the ones with a word in common. */
  private icon(value: unknown, target: string): void {
    const names = Object.keys(this.registry.icons);
    if (names.includes(value as string)) return;
    const words = String(value)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2);
    const similar = names.filter((name) => words.some((word) => name.includes(word))).slice(0, 12);
    const hint = similar.length ? `Similar: ${similar.join(', ')}` : 'The list of cards ends with every name';
    this.report(
      target,
      `there is no icon ${JSON.stringify(value)} in the brand or in the built-in set. ${hint}`,
    );
  }

  private text(value: unknown, max: number, multiline: boolean, target: string): void {
    if (typeof value !== 'string') return this.report(target, `must be text, not ${nameOf(value)}`);
    const { length } = stripMarkup(value);
    if (length > max) this.report(target, `has ${length} characters and the limit is ${max}`);
    if (!multiline && value.includes('\n')) this.report(target, 'must be a single line');
  }

  private number(
    value: unknown,
    { type, min, max }: { type: string; min?: number; max?: number },
    target: string,
  ): void {
    if (typeof value !== 'number' || !Number.isFinite(value)) return this.report(target, 'must be a number');
    if (type === 'integer' && !Number.isInteger(value)) this.report(target, 'must be a whole number');
    if (min !== undefined && value < min) this.report(target, `must be at least ${min}`);
    if (max !== undefined && value > max) this.report(target, `must be at most ${max}`);
  }

  private list(value: unknown, field: Extract<Field, { type: 'list' }>, target: string): void {
    if (!Array.isArray(value)) return this.report(target, `must be a list, not ${nameOf(value)}`);
    const min = field.min ?? 0;
    if (value.length < min) this.report(target, `has ${value.length} items and needs at least ${min}`);
    if (value.length > field.max)
      this.report(target, `has ${value.length} items and accepts up to ${field.max}`);
    const keys = value.map(itemKey);
    keys.forEach((key, i) => {
      if (keys.indexOf(key) !== i) this.report(`${target}.${key}`, 'repeats an id');
      this.field(value[i], field.of, `${target}.${key}`);
    });
  }

  private component(value: unknown, of: string, target: string): void {
    const id = of === 'any' ? (isData(value) ? value.card : undefined) : of;
    const card = typeof id === 'string' ? this.registry.findComponent(id) : undefined;
    if (!card) {
      const known = this.registry
        .components()
        .map((c) => c.id)
        .join(', ');
      return this.report(target, `must name a component in "card". Use: ${known}`);
    }
    this.fields(value, card.props, target, of === 'any' ? ['card', 'style'] : ['style']);
    if (isData(value) && value.style !== undefined)
      this.options(value.style, card.options ?? {}, `${target}.style`);
  }
}
