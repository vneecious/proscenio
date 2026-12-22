import { cornerRadius } from '../layout/box.js';
import { fixedBlock } from '../layout/context.js';
import type { CalculationBlock } from './block.js';

/** Width of a monospaced character, as a fraction of the font size. */
const CHARACTER = 0.605;
const [MINIMUM_SIZE, MAXIMUM_SIZE, LINE_HEIGHT, GAP, TITLE_HEIGHT] = [13, 16, 1.45, 28, 34];
const COMMENT = /^\s*("\s|\/\/|#|\*|--)/;

/** One or two code samples side by side. The font shrinks so that no line breaks. */
export const code: CalculationBlock = {
  about: 'Code samples side by side, in a font that fits the longest line',
  reads: ['samples'],
  measure({ props, pathOf, style }, ctx, width) {
    const samples = props.samples as { title?: string; code: string }[];
    const { theme, pen, sizes, motion } = ctx;
    const w = (width - GAP * (samples.length - 1)) / samples.length;
    const lines = samples.map((sample) => sample.code.replace(/\t/g, '  ').split('\n'));
    const longest = Math.max(...lines.flat().map((line) => line.length));
    const size = Math.min(MAXIMUM_SIZE, Math.floor(((w - 38) / longest / CHARACTER) * 2) / 2);
    if (size < MINIMUM_SIZE) {
      const fits = Math.floor((w - 38) / (MINIMUM_SIZE * CHARACTER));
      ctx.problems.push({
        target: pen.address(pathOf('samples')),
        message: `has a line with ${longest} characters and only ${fits} fit`,
      });
    }
    const titleHeight = samples.some((sample) => sample.title) ? TITLE_HEIGHT : 0;
    const codeHeight = Math.ceil(Math.max(...lines.map((l) => l.length)) * size * LINE_HEIGHT + 36);
    return fixedBlock(titleHeight + codeHeight, (x0, y) =>
      samples.forEach((sample, i) => {
        const x = x0 + i * (w + GAP);
        if (sample.title)
          pen.text(
            pathOf(`samples.${i}.title`),
            x,
            y,
            w,
            [{ text: sample.title, size: sizes.small, weight: 600, color: theme.text }],
            motion,
          );
        const paragraphs = lines[i].map((text) => ({
          text,
          size,
          mono: true,
          lineHeight: LINE_HEIGHT,
          color: COMMENT.test(text) ? theme.neutral : theme.onCode,
        }));
        pen.text(pathOf(`samples.${i}.code`), x, y + titleHeight, w, paragraphs, {
          ...motion,
          h: codeHeight,
          pad: [18, 18, 18, 20],
          fill: theme.code,
          border: theme.border,
          radius: cornerRadius(style.corners, ctx, 10),
        });
      }),
    );
  },
};
