import { colorOf, fixedBlock } from '../layout/context.js';
import type { CalculationBlock } from './block.js';
import { contain } from './picture.js';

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

/** Where a picture that is smaller than its area goes, on one axis. */
const START: Record<string, number> = { left: 0, top: 0, right: 1, bottom: 1 };

/** Another picture of the brand, in the version that suits the background. */
export const mark: CalculationBlock = {
  about:
    'A mark of the brand, whole, in the version that suits the background. Settings: name, height (pixels), align (left, center or right) and valign (top, middle or bottom)',
  reads: [],
  measure({ settings }, ctx, width) {
    const {
      name,
      height = 40,
      align = 'left',
      valign = 'top',
    } = settings as Record<string, string> & {
      height?: number;
    };
    const { marks } = ctx.brand;
    if (!Object.hasOwn(marks, name)) {
      const names = Object.keys(marks);
      const message = `asks for the mark "${name}", which the brand does not have. ${names.length ? `Use: ${names.join(', ')}` : 'It has none'}`;
      ctx.problems.push({ target: ctx.slideId, message });
      return null;
    }
    const { ratio } = marks[name][ctx.theme.logo];
    const size = contain({ x: 0, y: 0, w: width, h: height }, ratio);
    return fixedBlock(height, (x, y, w, h) => {
      const left = x + (w - size.w) * (START[align] ?? 0.5);
      const top = y + (h - size.h) * (START[valign] ?? 0.5);
      ctx.pen.add({ kind: 'mark', name, x: left, y: top, w: size.w, h: size.h });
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
