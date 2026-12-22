/**
 * Addresses such as "approval/flow.steps.2.title" name anything inside a deck. They are what a click on the screen
 * turns into, and what an AI uses to say what it is changing. List items with an id are addressed by it.
 */
import { itemKey } from '../cards/expression.js';
import { InputError } from '../errors.js';
import { stripMarkup } from '../text/measure.js';
import type { Deck } from './deck.js';

export type Container = Record<string | number, unknown>;
export const isContainer = (v: unknown): v is Container => typeof v === 'object' && v !== null;
const FORBIDDEN = ['__proto__', 'constructor', 'prototype'];

/** Finds the object that holds an address and the key inside it. */
export function locate(deck: Deck, address: string): { parent: Container; key: string | number } {
  const slash = address.indexOf('/');
  const id = slash < 0 ? address : address.slice(0, slash);
  const index = deck.slides.findIndex((slide) => slide.id === id);
  if (index < 0) throw new InputError(`there is no slide "${id}"`);
  let parent = deck.slides as unknown as Container;
  let key: string | number = index;
  for (const part of slash < 0 ? [] : address.slice(slash + 1).split('.')) {
    const next: unknown = parent[key];
    if (!isContainer(next) || FORBIDDEN.includes(part))
      throw new InputError(`the address "${address}" does not exist`);
    parent = next;
    key = part;
    if (!Array.isArray(next)) continue;
    const found = next.findIndex((item, i) => itemKey(item, i) === part);
    key = found >= 0 ? found : /^\d+$/.test(part) ? Number(part) : -1;
    if (key < 0 || key > next.length) throw new InputError(`there is no "${part}" in "${address}"`);
  }
  return { parent, key };
}

export function read(deck: Deck, address: string): unknown {
  const { parent, key } = locate(deck, address);
  return parent[key];
}

/** True when `address` is the same as `container` or something inside it. */
export const isWithin = (address: string, container: string): boolean =>
  address === container || ['/', '.'].some((separator) => address.startsWith(container + separator));

/** A few words that tell a person what an address is. */
export function describeAddress(deck: Deck, address: string): string {
  const number = deck.slides.findIndex((slide) => slide.id === address.split('/')[0]) + 1;
  let value: unknown;
  try {
    value = read(deck, address);
  } catch {
    value = '';
  }
  const text = isContainer(value)
    ? (value.title ?? value.heading ?? value.label ?? value.name ?? value.when ?? value.alt)
    : value;
  return `Slide ${number}${typeof text === 'string' && text ? `, "${stripMarkup(text).slice(0, 60)}"` : ''}`;
}
