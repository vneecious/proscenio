/** Checks that go beyond the shape of a card: references, linked cards and options must make sense together. */
import type { Problem } from '../errors.js';
import { blocks } from '../blocks/index.js';
import type { Card, Node, SlideCard, ComponentCard } from './card.js';
import { referencesIn } from './expression.js';
import type { Field, Fields } from './fields.js';
import type { CardRegistry } from './registry.js';

const ITEM_NAMES = ['item', 'index', 'number', 'count', 'first', 'last'];
const RESERVED = [...ITEM_NAMES, 'label', 'style', 'card', 'id'];

/** Direct children of a node, whatever its type. */
export function childrenOf(node: Node): Node[] {
  if (node.type === 'box') return [node.child];
  if (!('children' in node)) return [];
  return Array.isArray(node.children) ? node.children : [node.children.node];
}

export function* walkNodes(node: Node, path = 'body'): Generator<{ node: Node; path: string }> {
  yield { node, path };
  for (const [i, child] of childrenOf(node).entries()) yield* walkNodes(child, `${path}.${i}`);
}

/** Components a card depends on directly. */
export function dependenciesOf(card: Card): string[] {
  if (card.kind === 'frame') return [card.header.card, card.footer.card];
  const used = [...walkNodes(card.body)].flatMap(({ node }) =>
    node.type === 'use' && !node.card.startsWith('$') ? [node.card] : [],
  );
  const typed = Object.values(card.props).flatMap(componentTypes);
  return [...new Set([...used, ...typed])];
}

function componentTypes(field: Field): string[] {
  if (field.type === 'component') return field.of === 'any' ? [] : [field.of];
  if (field.type === 'list') return componentTypes(field.of);
  return field.type === 'object' ? Object.values(field.fields).flatMap(componentTypes) : [];
}

function acceptsAny(field: Field): boolean {
  if (field.type === 'component') return field.of === 'any';
  if (field.type === 'list') return acceptsAny(field.of);
  return field.type === 'object' && Object.values(field.fields).some(acceptsAny);
}

export function checkCard(card: Card, registry: CardRegistry): Problem[] {
  const problems: Problem[] = [];
  const report = (path: string, message: string) => problems.push({ target: `${card.id}/${path}`, message });

  for (const [name, option] of Object.entries(card.options ?? {})) {
    if (option.type === 'choice' && !option.of.includes(option.default as string))
      report(`options.${name}`, `has the default "${option.default}", which is not one of its choices`);
  }
  for (const id of dependenciesOf(card))
    if (!registry.findComponent(id)) report('body', `uses the component "${id}", which does not exist`);
  if (card.kind === 'frame') return problems;

  for (const name of Object.keys(card.props))
    if (RESERVED.includes(name)) report(`props.${name}`, 'uses a reserved name');
  if (card.kind === 'slide') {
    if (card.frame && registry.find(card.frame)?.kind !== 'frame')
      report('frame', `"${card.frame}" is not a frame`);
  } else if (Object.values(card.props).some(acceptsAny))
    report('props', 'only slides may accept "any" component');
  checkBody(card, report);
  return problems;
}

function checkBody(card: SlideCard | ComponentCard, report: (path: string, message: string) => void): void {
  for (const { node, path } of walkNodes(card.body)) {
    if (node.type === 'draw' && !Object.hasOwn(blocks, node.block))
      report(path, `draws "${node.block}", which does not exist. Use: ${Object.keys(blocks).join(', ')}`);
    const own = Object.fromEntries(
      Object.entries(node).filter(
        ([key]) => key !== 'child' && !(key === 'children' && Array.isArray(node[key as never])),
      ),
    );
    for (const reference of referencesIn(own)) {
      const message = checkReference(reference, card);
      if (message) report(path, message);
    }
  }
}

function checkReference(reference: string, card: SlideCard | ComponentCard): string | null {
  const [root, ...rest] = reference.slice(1).split('.');
  if (root === 'label' || ITEM_NAMES.includes(root)) return null;
  if (root === 'style') {
    return card.options && Object.hasOwn(card.options, rest[0])
      ? null
      : `refers to the option "${rest[0]}", which is not declared`;
  }
  let fields: Fields | undefined = card.props;
  for (const name of [root, ...rest]) {
    if (!fields) return null;
    if (!Object.hasOwn(fields, name)) return `refers to "${reference}", which is not declared in props`;
    const field: Field = fields[name];
    fields = field.type === 'object' ? field.fields : undefined;
  }
  return null;
}
