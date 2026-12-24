import { check, PAGE } from '@proscenio/engine';
import { describe, expect, it } from 'vitest';
import { deckOf, elementsOf, sceneOf } from './helpers.js';

const steps = (count: number, highlight?: number) =>
  Array.from({ length: count }, (_, i) => ({
    title: `Step ${i + 1}`,
    ...(i === highlight ? { highlight: true } : {}),
  }));
const process = (count: number) => ({ card: 'process', title: 'Process', flow: { steps: steps(count) } });
const boxes = (count: number) =>
  elementsOf(sceneOf(process(count)), 'text').filter((e) => e.target?.includes('steps.'));

describe('layout', () => {
  it('shares the width between the steps and breaks into rows when they get narrow', () => {
    const rowsOf = (count: number) => new Set(boxes(count).map(({ y }) => y)).size;
    expect(rowsOf(3)).toBe(1);
    expect(rowsOf(12)).toBeGreaterThan(1);
    expect(boxes(3)[0].w).toBeGreaterThan(boxes(4)[0].w);
  });

  it('gives every element the address of the data it came from', () => {
    expect(boxes(3).map(({ target }) => target)).toEqual([0, 1, 2].map((i) => `slide-1/flow.steps.${i}`));
  });

  it('connects each step to the next one', () => {
    expect(elementsOf(sceneOf(process(4)), 'connection')).toHaveLength(3);
  });

  it('gives a chart the room that is left', () => {
    const chart = { labels: ['A', 'B'], series: [{ name: 'Sales', values: [1, 2] }] };
    const [drawn] = elementsOf(sceneOf({ card: 'data-chart', title: 'Chart', chart }), 'chart');
    expect(drawn.h).toBeGreaterThan(PAGE.height / 2);
    expect(drawn.y + drawn.h).toBeLessThan(PAGE.height);
  });

  it.each([2, 5, 8])('lays out a tree with %i levels', (levels) => {
    const nodes = Array.from({ length: levels }, (_, i) => ({
      id: `n${i}`,
      title: `Level ${i + 1}`,
      ...(i ? { parent: `n${i - 1}` } : {}),
    }));
    const { errors } = check(deckOf({ card: 'hierarchy', title: 'Tree', tree: { nodes } }));
    expect(errors).toEqual([]);
  });
});

describe('check', () => {
  const messagesOf = (slide: Record<string, unknown>) =>
    check(deckOf(slide))
      .errors.map(({ target, message }) => `${target} ${message}`)
      .join('\n');

  it('says where the problem is and how to fix it', () => {
    expect(messagesOf({ ...process(3), title: 'x'.repeat(95) })).toMatch(/slide-1\/title .*95.*90/);
    expect(messagesOf({ card: 'nothing' })).toMatch(/"nothing", which does not exist/);
    expect(messagesOf({ ...process(3), color: '#ff0000' })).toMatch(/color/);
  });

  it('reports content taller than the slide instead of shrinking it', () => {
    const long = Array.from({ length: 12 }, () => ({
      title: 'A long title for a step',
      text: 'word '.repeat(23).trim(),
    }));
    expect(messagesOf({ ...process(3), flow: { steps: long } })).toMatch(/taller than the slide/);
  });

  it('warns when several items compete for attention', () => {
    const { warnings } = check(
      deckOf({ ...process(3), flow: { steps: steps(3).map((s) => ({ ...s, highlight: true })) } }),
    );
    expect(warnings[0].message).toMatch(/highlights more than one/);
  });

  it.each([
    [{ type: 'pie', series: [{ name: 'a', values: [1, -2, 3] }] }, /negative/],
    [
      {
        type: 'column',
        stack: 'percent',
        series: [
          { name: 'a', values: [1, -2, 3] },
          { name: 'b', values: [1, 2, 3] },
        ],
      },
      /cannot be negative/,
    ],
    [{ series: [{ name: 'a', values: [1, 2] }] }, /2 values and the chart has 3 labels/],
  ])('refuses numbers a chart cannot show (%#)', (chart, message) => {
    expect(
      messagesOf({ card: 'data-chart', title: 'Chart', chart: { labels: ['A', 'B', 'C'], ...chart } }),
    ).toMatch(message);
  });
  const crowded = (labels: number, series: number, changes: Record<string, unknown> = {}) =>
    messagesOf({
      card: 'data-chart',
      title: 'Chart',
      chart: {
        type: 'column',
        labels: Array.from({ length: labels }, (_, i) => `M${i + 1}`),
        series: Array.from({ length: series }, (_, s) => ({
          name: `Series ${s}`,
          values: Array.from({ length: labels }, (_, i) => 100 + i),
        })),
        ...changes,
      },
    });

  it('refuses columns too thin for their values, and says what to do', () => {
    expect(crowded(12, 5)).toMatch(/make 60 columns.*Use line or stacked columns/);
  });

  it.each([
    ['few columns', crowded(4, 3)],
    ['a line', crowded(12, 5, { type: 'line' })],
    ['stacked columns', crowded(12, 5, { stack: 'stacked' })],
  ])('accepts %s', (_, messages) => {
    expect(messages).toBe('');
  });

  it('refuses names that run into each other under the chart', () => {
    const labels = Array.from({ length: 12 }, (_, i) => `Distribution center ${i}`);
    expect(crowded(12, 1, { labels })).toMatch(/run into each other/);
  });
});

describe('draft', () => {
  const slides = [
    { card: 'cover', title: 'Launch' },
    { card: 'process', title: 'Steps', flow: { steps: [{ title: 'Brief' }, { title: 'Delivery' }] } },
  ];
  const deck = deckOf(...slides);
  const draw = (changes: object) => check({ ...deck, ...changes }).scenes;

  it('marks every page, on top of everything, in the language of the deck', () => {
    const scenes = draw({ status: 'draft', language: 'pt-BR' });
    expect(scenes).toHaveLength(2);
    for (const scene of scenes) {
      const mark = elementsOf(scene, 'text').at(-1)!;
      expect(scene.elements.at(-1)).toBe(mark);
      expect(mark.paragraphs[0].text).toBe('Rascunho');
      expect(mark.y).toBe(0);
    }
  });

  it('changes nothing but the mark', () => {
    const final = draw({ status: 'final' });
    expect(final).toEqual(draw({}));
    expect(draw({ status: 'draft' }).map(({ elements }) => elements.slice(0, -1))).toEqual(
      final.map(({ elements }) => elements),
    );
  });
});
