import { colorOf, fixedBlock } from '../layout/context.js';
import type { CalculationBlock } from './block.js';

/** The brand logo, in the version that suits the background. Draws nothing when the brand has no logo. */
export const logo: CalculationBlock = {
  about:
    'The brand logo. Settings: height in pixels (the size the brand defines for covers when omitted), align (right) and valign (middle)',
  reads: [],
  measure({ settings }, ctx) {
    const mark = ctx.brand.logo;
    if (!mark) return null;
    const h = typeof settings.height === 'number' ? settings.height : mark.coverHeight;
    return fixedBlock(h, (x, y, w, height) => {
      const width = h * mark.ratio;
      const left = settings.align === 'right' ? x + w - width : x;
      const top = settings.valign === 'middle' ? y + (height - h) / 2 : y;
      ctx.pen.add({ kind: 'logo', x: left, y: top, w: width, h });
    });
  },
};

export const pageNumber: CalculationBlock = {
  about: 'The number of the page. In PowerPoint it is a real slide number field',
  reads: [],
  measure: (_, ctx) =>
    fixedBlock(
      18,
      (x, y, w, h) => void ctx.pen.add({ kind: 'pageNumber', x, y, w, h, color: colorOf('muted', ctx) }),
    ),
};
