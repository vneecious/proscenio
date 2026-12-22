import { findUnsafeMarkup } from '../render/embed.js';
import { MINIMUM_TEXT } from '../layout/context.js';
import type { CalculationBlock } from './block.js';

interface EmbedProps {
  format: 'svg' | 'html';
  markup: string;
  alt: string;
  width: number;
  height: number;
}

const FONT_SIZES = [
  /\bfont-size\s*[:=]\s*["']?\s*([\d.]+)(?:px)?\s*(?=[;"'}!]|$)/g,
  /\bfont\s*:[^;"'}]*?([\d.]+)px/g,
];

/** Smallest text the markup declares, in its own units. Undefined when it declares none, or scales parts of itself. */
function smallestText(markup: string): number | undefined {
  if (/\b(?:scale[XY]?|matrix)\s*\(|\bzoom\s*:/i.test(markup)) return undefined;
  const sizes = FONT_SIZES.flatMap((pattern) =>
    [...markup.matchAll(pattern)].map((match) => Number(match[1])),
  );
  const visible = sizes.filter((size) => size > 0);
  return visible.length ? Math.min(...visible) : undefined;
}

/** How much one unit of the drawing measures on the slide. An SVG fits its viewBox inside the picture. */
function unitOf({ format, markup, width }: EmbedProps, w: number, h: number): number {
  const box =
    format === 'svg' &&
    /\sviewBox\s*=\s*["']([^"']+)/
      .exec(markup)?.[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
  return box && box[2] > 0 && box[3] > 0 ? Math.min(w / box[2], h / box[3]) : w / width;
}

/** Ready-made SVG or HTML, scaled down when it does not fit the width. */
export const embed: CalculationBlock = {
  about: 'Isolated SVG or HTML. It becomes a picture in PowerPoint',
  reads: ['format', 'markup', 'alt', 'width', 'height'],
  measure({ props, pathOf }, { pen, problems, motion }, available) {
    const data = props as unknown as EmbedProps;
    const { format, markup, alt, width, height } = data;
    const target = pen.address(pathOf('markup').replace(/\.?markup$/, ''));
    const unsafe = findUnsafeMarkup(markup, format);
    if (unsafe) problems.push({ target: pen.address(pathOf('markup')), message: unsafe });
    const scale = Math.min(1, available / width);
    const [w, h] = [width * scale, height * scale];
    const text = (smallestText(markup) ?? Infinity) * unitOf(data, w, h);
    if (text < MINIMUM_TEXT - 0.05)
      problems.push({
        target,
        message: `the smallest text ends at ${text.toFixed(1)} on the slide, and under ${MINIMUM_TEXT} nobody can read it. Give the drawing a wider area, split it in two slides, or redraw it with larger text`,
      });
    return {
      height: h,
      maxHeight: h,
      draw: (x, y, room) =>
        void pen.add({
          kind: 'embed',
          target,
          format,
          markup,
          alt,
          x: x + (room - w) / 2,
          y,
          w,
          h,
          designWidth: width,
          designHeight: height,
          ...motion,
        }),
    };
  },
};
