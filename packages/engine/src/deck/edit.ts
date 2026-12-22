/**
 * Edits. A person points at something and asks for a change, an AI answers with changes, and the engine applies only
 * the ones inside what was pointed at. Everything else is locked by construction, not by trusting the AI.
 */
import { z } from 'zod';
import { InputError, schemaError } from '../errors.js';
import { mergeStyles, stylesSchema } from '../template/template.js';
import { isContainer, isWithin, locate, type Container } from './address.js';
import { slideSchema, type Deck, type Slide } from './deck.js';

/** Target that means "the whole deck", for general requests. */
export const EVERYTHING = '*';

const after = z.string().nullable().describe('Id of the slide that comes before, or null for the beginning');
const changeSchema = z.union([
  z.strictObject({ set: z.string().describe('Address'), value: z.json() }),
  z.strictObject({ remove: z.string().describe('Address') }),
  z.strictObject({ styles: stylesSchema.describe('Changes the look of a card in the whole deck') }),
  z.strictObject({ insert: slideSchema, after }),
  z.strictObject({ move: z.string().describe('Id of the slide'), after }),
]);
export const editSchema = z.strictObject({
  targets: z
    .array(z.string())
    .min(1)
    .describe('Addresses the person pointed at, or ["*"] for a general request'),
  changes: z.array(changeSchema).min(1),
});
export type Edit = z.infer<typeof editSchema>;
export type Change = z.infer<typeof changeSchema>;

interface Removal {
  parent: Container;
  key: string | number;
}

/** Applies an edit to a copy of the deck. Throws, changing nothing, when a change goes outside the targets. */
export function applyEdit(deck: Deck, input: unknown): Deck {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) throw schemaError('invalid edit', parsed.error.issues);
  const { targets, changes } = parsed.data;
  const copy = structuredClone(deck);
  const removals: Removal[] = [];
  const isGeneral = targets.includes(EVERYTHING);
  const requireGeneral = (what: string) => {
    if (!isGeneral)
      throw new InputError(`${what} is only possible in a general request, with targets ["${EVERYTHING}"]`);
  };
  const requireTarget = (address: string) => {
    if (!isGeneral && !targets.some((target) => isWithin(address, target)))
      throw new InputError(`"${address}" was not pointed at and is locked. Allowed: ${targets.join(', ')}`);
  };
  for (const change of changes) {
    if ('set' in change) {
      requireTarget(change.set);
      setValue(copy, change.set, change.value);
    } else if ('remove' in change) {
      requireTarget(change.remove);
      removals.push(locate(copy, change.remove));
    } else if ('styles' in change) {
      requireGeneral('changing the look of a card in the whole deck');
      copy.styles = mergeStyles(copy.styles, change.styles);
    } else if ('insert' in change) {
      requireGeneral('adding a slide');
      insertAfter(copy.slides, change.insert, change.after);
    } else {
      requireGeneral('moving a slide');
      const { key } = locate(copy, change.move);
      const [slide] = copy.slides.splice(key as number, 1);
      insertAfter(copy.slides, slide, change.after);
    }
  }
  removeAll(removals);
  return copy;
}

/** The id of a slide or an item is its address, so replacing the content must keep it. */
function setValue(deck: Deck, address: string, value: unknown): void {
  const { parent, key } = locate(deck, address);
  const before = parent[key];
  if (isContainer(before) && typeof before.id === 'string' && (!isContainer(value) || value.id !== before.id))
    throw new InputError(`"${address}" must keep the id "${before.id}"`);
  parent[key] = structuredClone(value);
}

function insertAfter(slides: Slide[], slide: Slide, previous: string | null): void {
  const index = previous === null ? -1 : slides.findIndex(({ id }) => id === previous);
  if (previous !== null && index < 0) throw new InputError(`there is no slide "${previous}"`);
  slides.splice(index + 1, 0, slide);
}

/** Removes from the end to the beginning, so that indexes stay valid along the way. */
function removeAll(removals: Removal[]): void {
  const sorted = [...removals].sort((a, b) =>
    typeof a.key === 'number' && typeof b.key === 'number' ? b.key - a.key : 0,
  );
  for (const { parent, key } of sorted) {
    if (Array.isArray(parent)) parent.splice(key as number, 1);
    else Reflect.deleteProperty(parent, key);
  }
}
