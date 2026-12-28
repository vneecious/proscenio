import { createCanvas } from '@napi-rs/canvas';
import { loadTemplate } from '@proscenio/cli';
import { expect, it } from 'vitest';
import { familiesOf } from '../src/fonts.js';
import { layOutText } from '../src/text.js';

const ctx = createCanvas(1, 1).getContext('2d');
const families = familiesOf(loadTemplate('pirilume', 'examples').brand);
const linesOf = (text: string, width: number, more: { mono?: boolean } = {}) =>
  layOutText(ctx, { text, size: 20, color: '#000000', ...more }, width, { families }).lines.map(({ runs }) =>
    runs.map((run) => run.text).join(''),
  );

// What Chrome does with the same texts and the same font.
it('breaks lines after a space or a hyphen, and never at a slash', () => {
  expect(linesOf('sell-out e pré-lançamento', 60)).toEqual(['sell-', 'out e', 'pré-', 'lançamento']);
  expect(linesOf('e/ou 50%/50%', 50)).toEqual(['e/ou', '50%/50%']);
  expect(linesOf('25-34 anos', 30)).toEqual(['25-', '34', 'anos']);
  expect(linesOf('São Paulo—Curitiba', 100)).toEqual(['São Paulo', '—Curitiba']);
});

it('keeps the lines that the text asks for, and the spaces of code', () => {
  expect(linesOf('One\n\nTwo   words', 400)).toEqual(['One', '', 'Two words']);
  expect(linesOf('a  b\n  c', 10, { mono: true })).toEqual(['a  b', '  c']);
});

it('keeps together a word that is only partly bold', () => {
  const layout = layOutText(ctx, { text: 'A **bol**d word', size: 20, color: '#000000' }, 62, { families });
  expect(layout.lines.map(({ runs }) => runs.map(({ text, weight }) => [text, weight]))).toEqual([
    [
      ['A ', 400],
      ['bol', 650],
      ['d', 400],
    ],
    [['word', 400]],
  ]);
});
