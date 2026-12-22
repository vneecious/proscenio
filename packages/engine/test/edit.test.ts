import { applyEdit } from '@proscenio/engine';
import { describe, expect, it } from 'vitest';
import { deckOf } from './helpers.js';

const deck = () =>
  deckOf(
    { title: 'Process', flow: { steps: [{ title: 'Brief' }, { title: 'Client approves' }] } },
    { title: 'Other', flow: { steps: [{ title: 'A' }, { title: 'B' }] } },
  );
const edit = (targets: string[], ...changes: unknown[]) => applyEdit(deck(), { targets, changes });

describe('applyEdit', () => {
  it('changes only what was pointed at', () => {
    const changed = edit(['slide-1/flow.steps.1'], { set: 'slide-1/flow.steps.1.title', value: 'Approval' });
    const expected = deck();
    (expected.slides[0].flow as { steps: { title: string }[] }).steps[1].title = 'Approval';
    expect(changed).toEqual(expected);
  });

  it.each([
    ['a sibling', { set: 'slide-1/flow.steps.0.title', value: 'x' }],
    ['another slide', { set: 'slide-2/title', value: 'x' }],
    ['an address that only starts the same way', { set: 'slide-1/flow.steps.10', value: 'x' }],
    ['removing something else', { remove: 'slide-1/flow.steps.0' }],
  ])('refuses %s', (_, change) => {
    expect(() => edit(['slide-1/flow.steps.1'], change)).toThrow(/locked/);
  });

  it.each([
    ['the look of a card', { styles: { flow: { connector: 'chevron' } } }],
    ['the order', { move: 'slide-2', after: null }],
    ['the slides', { insert: { id: 'new', card: 'section' }, after: null }],
  ])('changes %s only in a general request', (_, change) => {
    expect(() => edit(['slide-1'], change)).toThrow(/general request/);
    expect(() => edit(['*'], change)).not.toThrow();
  });

  it('moves slides', () => {
    expect(edit(['*'], { move: 'slide-2', after: null }).slides.map(({ id }) => id)).toEqual([
      'slide-2',
      'slide-1',
    ]);
  });

  it('removes several items of a list in the same edit', () => {
    const changed = edit(['*'], { remove: 'slide-1/flow.steps.0' }, { remove: 'slide-1/flow.steps.1' });
    expect(changed.slides[0].flow).toEqual({ steps: [] });
  });

  it('keeps the id of a slide', () => {
    expect(() => edit(['slide-1'], { set: 'slide-1', value: { id: 'other', card: 'section' } })).toThrow(
      /must keep the id/,
    );
  });

  it('cannot reach the prototype of an object', () => {
    expect(() => edit(['*'], { set: 'slide-1/__proto__.polluted', value: true })).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
