import {
  baseTemplate,
  builtInRegistry,
  CardRegistry,
  deckJsonSchema,
  describeCards,
  proveCard,
} from '@proscenio/engine';
import { describe, expect, it } from 'vitest';

const registry = builtInRegistry();
const drawable = [...registry.components(), ...registry.slides()];

const component = (changes: Record<string, unknown> = {}) => ({
  format: 1,
  kind: 'component',
  id: 'badge',
  version: '1.0.0',
  name: 'Badge',
  purpose: 'A short word in a box.',
  props: { word: { type: 'text', max: 20, required: true } },
  outputs: { html: 'Text.', pdf: 'Text.', pptx: 'Editable text.' },
  body: { type: 'text', paragraphs: [{ text: '$word' }] },
  example: { word: 'New' },
  ...changes,
});

describe('built-in cards', () => {
  it.each(drawable.map((card) => [card.id, card] as const))(
    '%s lays out with little, typical and many items',
    (_, card) => {
      const failed = proveCard(card, baseTemplate()).filter(
        (proof) => proof.required && proof.problems.length,
      );
      expect(failed).toEqual([]);
    },
  );

  it('are all explained to an AI, in text and as JSON Schema', () => {
    const text = describeCards(registry);
    const schema = JSON.stringify(deckJsonSchema(registry));
    for (const { id } of drawable) {
      expect(text).toContain(`- ${id}:`);
      expect(schema).toContain(`"${id}"`);
    }
  });
});

describe('CardRegistry', () => {
  it('accepts a new component without touching the engine', () => {
    expect(registry.extend([component()]).findComponent('badge')?.name).toBe('Badge');
    expect(registry.find('badge')).toBeUndefined();
  });

  it.each([
    ['a repeated id', component({ id: 'table' }), /already exists/],
    [
      'a reference to a prop that does not exist',
      component({ body: { type: 'text', paragraphs: [{ text: '$wrod' }] } }),
      /\$wrod.*not declared/,
    ],
    [
      'a component that does not exist',
      component({ body: { type: 'use', card: 'nothing' } }),
      /"nothing", which does not exist/,
    ],
    [
      'a calculation that does not exist',
      component({ body: { type: 'draw', block: 'magic' } }),
      /draws "magic"/,
    ],
    [
      'a default that is not a choice',
      component({ options: { tone: { type: 'choice', of: ['a', 'b'], default: 'c', about: 'Tone' } } }),
      /not one of its choices/,
    ],
    ['an unknown key', component({ script: 'alert(1)' }), /invalid card "badge"/],
    ['a component without its outputs', component({ outputs: undefined }), /outputs/],
  ])('refuses %s', (_, card, message) => {
    expect(() => registry.extend([card])).toThrow(message);
  });

  it('refuses cards that refer to each other in a circle', () => {
    const a = component({ id: 'a', body: { type: 'use', card: 'b' } });
    const b = component({ id: 'b', body: { type: 'use', card: 'a' } });
    expect(() => CardRegistry.create([a, b])).toThrow(/circle/);
  });
});
