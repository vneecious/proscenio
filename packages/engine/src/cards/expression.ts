/**
 * Expressions let a card point at its data without code. There are only a few forms:
 *
 * - `"$items"`, `"$item.title"`, `"$style.corners"`: a reference;
 * - `{ "when": condition, "then": a, "else": b }`;
 * - `{ "match": value, "cases": { "x": a }, "else": b }`;
 * - `{ "join": [a, b], "with": ": " }`: text put together, skipping empty parts;
 * - anything else is a literal.
 *
 * Conditions may use `{ "eq": [a, b] }`, `{ "not": a }`, `{ "all": [...] }` and `{ "any": [...] }`.
 */
import type { Expression } from './card.js';

/** A value and the address it came from. The address is what makes "point and ask" possible. */
export interface Bound {
  value: unknown;
  /** Address inside the slide, such as "flow.steps.2". Undefined for literals and computed values. */
  path?: string;
}
export type Scope = Readonly<Record<string, Bound>>;

const LITERAL: Bound = { value: undefined };
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const isReference = (e: unknown): e is string => typeof e === 'string' && /^\$[a-z]/.test(e);

/** Items with an id are addressed by it, so that reordering a list does not change what an address means. */
export function itemKey(item: unknown, index: number): string {
  return isObject(item) && typeof item.id === 'string' ? item.id : String(index);
}

function follow(reference: string, scope: Scope): Bound {
  const [root, ...keys] = reference.slice(1).split('.');
  let current = scope[root] ?? LITERAL;
  for (const key of keys) {
    const value =
      isObject(current.value) && Object.hasOwn(current.value, key) ? current.value[key] : undefined;
    current = { value, path: current.path === undefined ? undefined : `${current.path}.${key}` };
  }
  return current;
}

/** Resolves an expression, keeping the address when it is a reference. */
export function resolve(e: Expression | undefined, scope: Scope): Bound {
  if (isReference(e)) return follow(e, scope);
  if (!isObject(e)) return { value: e };
  if ('when' in e) return resolve(test(e.when, scope) ? e.then : e.else, scope);
  if ('match' in e) {
    const key = String(evaluate(e.match, scope));
    const cases = isObject(e.cases) ? e.cases : {};
    return resolve(Object.hasOwn(cases, key) ? cases[key] : e.else, scope);
  }
  if (Array.isArray(e.join)) {
    const parts = e.join
      .map((part) => evaluate(part, scope))
      .filter((part) => part !== undefined && part !== '');
    return { value: parts.join(typeof e.with === 'string' ? e.with : ' ') };
  }
  if ('eq' in e || 'not' in e || 'all' in e || 'any' in e) return { value: test(e, scope) };
  return { value: e };
}

export const evaluate = (e: Expression | undefined, scope: Scope): unknown => resolve(e, scope).value;

/** Truthiness of a condition. An empty list counts as false. */
export function test(e: Expression | undefined, scope: Scope): boolean {
  if (isObject(e)) {
    if (Array.isArray(e.eq)) return evaluate(e.eq[0], scope) === evaluate(e.eq[1], scope);
    if ('not' in e) return !test(e.not, scope);
    if (Array.isArray(e.all)) return e.all.every((c) => test(c, scope));
    if (Array.isArray(e.any)) return e.any.some((c) => test(c, scope));
  }
  const value = evaluate(e, scope);
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

/** Every reference used by an expression, to check a card before it is ever drawn. */
export function referencesIn(e: unknown): string[] {
  if (isReference(e)) return [e];
  if (Array.isArray(e)) return e.flatMap(referencesIn);
  return isObject(e) ? Object.values(e).flatMap(referencesIn) : [];
}
