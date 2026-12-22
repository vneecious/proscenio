/** The set of cards available to a deck: the ones that ship with the engine plus the ones a template adds. */
import { InputError, schemaError } from '../errors.js';
import { cardSchema, type Card, type ComponentCard, type FrameCard, type SlideCard } from './card.js';
import { BUILT_IN_ICONS, type Icons } from './icons.js';
import { checkCard, dependenciesOf } from './check-card.js';

export function parseCard(input: unknown): Card {
  const result = cardSchema.safeParse(input);
  const id = (input as { id?: unknown } | null)?.id;
  if (!result.success)
    throw schemaError(`invalid card "${typeof id === 'string' ? id : '?'}"`, result.error.issues);
  return result.data;
}

export class CardRegistry {
  private readonly cards: ReadonlyMap<string, Card>;

  private constructor(
    cards: ReadonlyMap<string, Card>,
    /** Icons by name. */
    readonly icons: Icons,
  ) {
    this.cards = cards;
  }

  /** The same cards with the icons of a brand, which win over the built-in ones of the same name. */
  withIcons(icons: Icons): CardRegistry {
    return new CardRegistry(this.cards, { ...BUILT_IN_ICONS, ...icons });
  }

  /** Builds a registry and checks every card in it. Ids are unique across all kinds, because styles refer to them. */
  static create(inputs: readonly unknown[]): CardRegistry {
    return new CardRegistry(new Map(), BUILT_IN_ICONS).extend(inputs);
  }

  /** A new registry with more cards. An existing card is never replaced: a different design is a different card. */
  extend(inputs: readonly unknown[]): CardRegistry {
    if (!inputs.length) return this;
    const cards = new Map(this.cards);
    const added = inputs.map(parseCard);
    for (const card of added) {
      if (cards.has(card.id)) throw new InputError(`the card "${card.id}" already exists. Choose another id`);
      cards.set(card.id, card);
    }
    const registry = new CardRegistry(cards, this.icons);
    const problems = added.flatMap((card) => checkCard(card, registry));
    if (!problems.length) for (const card of added) registry.assertNoCycle(card);
    if (problems.length) throw new InputError('invalid cards', problems);
    return registry;
  }

  find(id: string): Card | undefined {
    return this.cards.get(id);
  }
  findComponent(id: string): ComponentCard | undefined {
    const card = this.cards.get(id);
    return card?.kind === 'component' ? card : undefined;
  }
  findSlide(id: string): SlideCard | undefined {
    const card = this.cards.get(id);
    return card?.kind === 'slide' ? card : undefined;
  }
  findFrame(id: string): FrameCard | undefined {
    const card = this.cards.get(id);
    return card?.kind === 'frame' ? card : undefined;
  }
  all(): Card[] {
    return [...this.cards.values()];
  }
  components(): ComponentCard[] {
    return this.all().filter((card) => card.kind === 'component');
  }
  slides(): SlideCard[] {
    return this.all().filter((card) => card.kind === 'slide');
  }

  private assertNoCycle(card: Card, trail: string[] = []): void {
    if (trail.includes(card.id))
      throw new InputError(`cards refer to each other in a circle: ${[...trail, card.id].join(' > ')}`);
    for (const id of dependenciesOf(card)) this.assertNoCycle(this.cards.get(id)!, [...trail, card.id]);
  }
}
