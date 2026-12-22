import { emptyBlock, fixedBlock, UNBOUNDED } from '../layout/context.js';
import type { CalculationBlock } from './block.js';

const MINIMUM_HEIGHT = 160;

/** A picture that keeps its proportions, or fills its area when the card sets "cover". */
export const image: CalculationBlock = {
  about: 'A picture. Settings: cover (fills the area and crops the excess), radius (pixels), circle',
  reads: ['file', 'alt', 'focus'],
  measure({ props, pathOf, settings, style }, ctx, width) {
    const {
      file,
      alt = '',
      focus,
    } = props as { file: string; alt?: string; focus?: { x: number; y: number } };
    const target = ctx.pen.address(pathOf('file'));
    const common = { kind: 'image' as const, target, file, alt, ...ctx.motion };
    const radius = typeof settings.radius === 'number' ? settings.radius : undefined;
    if (settings.circle) {
      return fixedBlock(
        width,
        (x, y, w) => void ctx.pen.add({ ...common, x, y, w, h: w, cover: true, focus, radius: w / 2 }),
      );
    }
    if (settings.cover) {
      return {
        height: 100,
        maxHeight: UNBOUNDED,
        draw: (x, y, w, h) => void ctx.pen.add({ ...common, x, y, w, h, cover: true, focus, radius }),
      };
    }
    let size: { width: number; height: number };
    try {
      size = ctx.imageSize(file);
    } catch (error) {
      ctx.problems.push({ target, message: `cannot be read: ${(error as Error).message}` });
      return emptyBlock();
    }
    const natural = (width * size.height) / size.width;
    const border = style.border ? ctx.theme.border : undefined;
    return {
      height: Math.min(natural, MINIMUM_HEIGHT),
      maxHeight: natural,
      draw: (x, y, w, h) => {
        const scale = Math.min(w / size.width, h / size.height);
        ctx.pen.add({ ...common, x, y, w: size.width * scale, h: size.height * scale, border, radius });
      },
    };
  },
};
