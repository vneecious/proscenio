import { cornerRadius } from '../layout/box.js';
import { colorOf, fixedBlock } from '../layout/context.js';
import type { CalculationBlock } from './block.js';
import { drawIcon } from './symbols.js';

/** Share of the plate an icon takes. */
const ON_PLATE = 0.54;

export const icon: CalculationBlock = {
  about:
    'An icon of the brand or of the built-in set. Settings: name, size (pixels), plate (none, circle or square)',
  reads: [],
  measure({ settings }, ctx) {
    const { name, plate = 'none', size = 40 } = settings as { name: string; plate?: string; size?: number };
    return fixedBlock(size, (x, y) => {
      const { pen, theme, motion } = ctx;
      if (plate === 'none') return drawIcon(ctx, name, { x, y, w: size }, colorOf('accentText', ctx), motion);
      const radius = plate === 'circle' ? size / 2 : cornerRadius('brand', ctx, 14);
      pen.text(undefined, x, y, size, [], { ...motion, h: size, radius, fill: theme.accent });
      const inner = size * ON_PLATE;
      const offset = (size - inner) / 2;
      drawIcon(ctx, name, { x: x + offset, y: y + offset, w: inner }, theme.onAccent, motion);
    });
  },
};
