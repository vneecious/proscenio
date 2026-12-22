import type { Field, Fields } from '../cards/fields.js';
import { itemKey } from '../cards/expression.js';
import type { CardRegistry } from '../cards/registry.js';
import { isData } from '../cards/validate-data.js';

export interface Visitor {
  /** Called for each component instance in the data, outermost first. */
  component?(cardId: string, data: Record<string, unknown>, path: string): void;
  /** Called for each text, image or other plain value. */
  value?(value: unknown, field: Field, path: string): void;
}

/** Walks valid deck data following the fields of its cards. */
export function walkData(
  data: Record<string, unknown>,
  fields: Fields,
  registry: CardRegistry,
  visitor: Visitor,
  prefix: string,
): void {
  const visit = (value: unknown, field: Field, path: string): void => {
    if (value === undefined) return;
    if (field.type === 'list')
      return (value as unknown[]).forEach((item, i) => visit(item, field.of, `${path}.${itemKey(item, i)}`));
    if (field.type === 'object' && isData(value))
      return walkData(value, field.fields, registry, visitor, `${path}.`);
    if (field.type !== 'component' || !isData(value)) return visitor.value?.(value, field, path);
    const id = field.of === 'any' ? String(value.card) : field.of;
    visitor.component?.(id, value, path);
    const card = registry.findComponent(id);
    if (card) walkData(value, card.props, registry, visitor, `${path}.`);
  };
  for (const [name, field] of Object.entries(fields)) visit(data[name], field, `${prefix}${name}`);
}
