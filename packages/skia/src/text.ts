/** Breaks a paragraph in lines and draws it, with the same rules as a browser. */
import type { SKRSContext2D } from '@napi-rs/canvas';
import { lineHeightOf, parseRuns, type Paragraph } from '@proscenio/engine';
import { baselineOf, useTypeface, type Families, type Typeface } from './fonts.js';

/** What "**bold**" weighs in the HTML. */
const BOLD = 650;
/** Widths are sums of fractions, so a line that fits exactly can be a hair wider. */
const ROUNDING = 0.02;

interface Run {
  text: string;
  weight: number;
}
interface Line {
  runs: (Run & { x: number })[];
  width: number;
}
export interface TextLayout {
  paragraph: Paragraph;
  lines: Line[];
  lineHeight: number;
  baseline: number;
  height: number;
  typefaceOf: (weight: number) => Typeface;
}
export interface TextOptions {
  families: Families;
  /** Extra space after each character, as a part of the size. */
  spacing?: number;
  /** Everything in one line, whatever its width. */
  isSingleLine?: boolean;
}

/** Spaces, except the ones that keep two words together. */
const SPACES = /([ \t\r]+)/;
/** After a hyphen or a dash inside a word, and around a long dash. */
const INSIDE_WORD = /(?<=[^\s\-–—][-–]+)(?=[^\s\-–—])|(?<=[^\s—])(?=—)|(?<=—)(?=[^\s—])/;

/** Pieces that never break, each with the space that comes before it. */
function* piecesOf(runs: readonly Run[]): Generator<{ space: Run[]; word: Run[] }> {
  let piece: { space: Run[]; word: Run[] } = { space: [], word: [] };
  for (const { text, weight } of runs) {
    for (const [i, part] of text.split(SPACES).entries()) {
      if (part === '') continue;
      if (i % 2 === 1) {
        if (piece.word.length) {
          yield piece;
          piece = { space: [], word: [] };
        }
        // As in HTML, many spaces are one.
        piece.space = [{ text: ' ', weight }];
        continue;
      }
      for (const [n, word] of part.split(INSIDE_WORD).entries()) {
        if (n > 0) {
          yield piece;
          piece = { space: [], word: [] };
        }
        piece.word.push({ text: word, weight });
      }
    }
  }
  if (piece.word.length) yield piece;
}

export function layOutText(
  ctx: SKRSContext2D,
  paragraph: Paragraph,
  maxWidth: number,
  { families, spacing = 0, isSingleLine = false }: TextOptions,
): TextLayout {
  const { size, weight = 400, mono, font = 'body' } = paragraph;
  const family = families[mono ? 'mono' : font];
  const typefaceOf = (value: number) => ({ family, size, weight: value, spacing: size * spacing });
  const widthOf = (runs: readonly Run[]) =>
    runs.reduce((total, run) => {
      useTypeface(ctx, typefaceOf(run.weight));
      return total + ctx.measureText(run.text).width;
    }, 0);

  const breakLine = (runs: readonly Run[]): Run[][] => {
    const lines: Run[][] = [[]];
    let width = 0;
    for (const { space, word } of piecesOf(runs)) {
      const line = lines.at(-1)!;
      const gap = line.length ? space : [];
      const wanted = widthOf([...gap, ...word]);
      if (line.length && width + wanted > maxWidth + ROUNDING) {
        lines.push([...word]);
        width = widthOf(word);
      } else {
        line.push(...gap, ...word);
        width += wanted;
      }
    }
    return lines;
  };

  const lines = splitLines(paragraph, weight)
    .flatMap((runs) => (mono || isSingleLine ? [runs] : breakLine(runs)))
    .map((runs): Line => {
      let width = 0;
      const placed = joinEqual(runs).map((run) => {
        const x = width;
        width += widthOf([run]);
        return { ...run, x };
      });
      return { runs: placed, width };
    });
  const lineHeight = lineHeightOf(paragraph);
  const baseline = baselineOf(ctx, typefaceOf(weight), lineHeight);
  return { paragraph, lines, lineHeight, baseline, height: lines.length * lineHeight, typefaceOf };
}

/** The lines that the text itself asks for. */
function splitLines({ text, mono }: Paragraph, weight: number): Run[][] {
  if (mono) return text.split('\n').map((line) => [{ text: line, weight }]);
  const lines: Run[][] = [[]];
  for (const run of parseRuns(text))
    for (const [i, part] of run.text.split('\n').entries()) {
      if (i > 0) lines.push([]);
      if (part) lines.at(-1)!.push({ text: part, weight: run.bold ? BOLD : weight });
    }
  return lines;
}

/** Letters drawn together keep the space that the font puts between each pair. */
function joinEqual(runs: readonly Run[]): Run[] {
  const joined: Run[] = [];
  for (const run of runs) {
    const last = joined.at(-1);
    if (last?.weight === run.weight) last.text += run.text;
    else joined.push({ ...run });
  }
  return joined;
}

export function drawText(ctx: SKRSContext2D, layout: TextLayout, x: number, y: number, width: number): void {
  const { paragraph, lines, lineHeight, baseline, typefaceOf } = layout;
  ctx.fillStyle = paragraph.color;
  lines.forEach((line, i) => {
    const left = paragraph.center ? x + (width - line.width) / 2 : x;
    for (const run of line.runs) {
      useTypeface(ctx, typefaceOf(run.weight));
      ctx.fillText(run.text, left + run.x, y + i * lineHeight + baseline);
    }
  });
}

/** What a person reads, without the marks of bold. */
export const plainText = ({ text, mono }: Paragraph): string =>
  mono
    ? text
    : parseRuns(text)
        .map((run) => run.text)
        .join('');
