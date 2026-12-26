import { emptyBlock, fixedBlock, UNBOUNDED, type LayoutContext } from '../layout/context.js';
import { PAGE, type Rect } from '../layout/scene.js';
import { polygon } from '../layout/shapes.js';
import type { BlockInput, CalculationBlock } from './block.js';
import { qrPath } from './symbols.js';

interface Picture {
  file?: string;
  alt?: string;
  focus?: { x: number; y: number };
}

/**
 * The object the picture is in: the one the card names, such as "photo" or "item.photo" inside a list, or the props of
 * the component. Empty when it was not given.
 */
function sourceOf({ props, settings }: BlockInput): Record<string, unknown> {
  if (typeof settings.from !== 'string') return props;
  const inside = (value: unknown, key: string) => (value as Record<string, unknown> | undefined)?.[key];
  return (settings.from.split('.').reduce(inside, props) ?? {}) as Record<string, unknown>;
}
const pathIn = ({ settings, pathOf }: BlockInput, key: string) =>
  pathOf(typeof settings.from === 'string' ? `${settings.from}.${key}` : key);

/** The largest rectangle with these proportions inside an area, in the middle of it. */
export function contain(area: Rect, ratio: number): Rect {
  const w = Math.min(area.w, area.h * ratio);
  const h = w / ratio;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

/** Width divided by height, or nothing when the file cannot be read, which is reported. */
export function ratioOf(file: string, target: string, ctx: LayoutContext): number | undefined {
  try {
    const { width, height } = ctx.imageSize(file);
    return width / height;
  } catch (error) {
    ctx.problems.push({ target, message: `cannot be read: ${(error as Error).message}` });
    return undefined;
  }
}

/** A picture with a height of its own. Unlike "image", it lines up with others whatever their proportions. */
export const picture: CalculationBlock = {
  about:
    'A picture in a fixed area. Settings: height (pixels), fit (fill or whole), grows (true, or up to this height), from (prop that holds it, or item.photo inside a list), key (field with the file), even (whole pictures of the same visual weight)',
  reads: [],
  measure(input, ctx) {
    const {
      height = 200,
      fit = 'fill',
      grows,
      key = 'file',
      even,
    } = input.settings as {
      height?: number;
      fit?: string;
      grows?: boolean | number;
      key?: string;
      even?: boolean;
    };
    const source = sourceOf(input);
    const file = source[key] as string | undefined;
    if (!file) return null;
    const { alt, focus } = source as Picture;
    const name = (source.name as string | undefined) ?? '';
    const target = ctx.pen.address(pathIn(input, key));
    const common = { kind: 'image' as const, target, file, alt: alt ?? name, ...ctx.motion };
    const maxHeight = typeof grows === 'number' ? grows : grows ? UNBOUNDED : height;
    if (fit === 'fill') {
      return {
        height,
        maxHeight,
        draw: (x, y, w, h) => {
          // Round corners at the edge of the page would show the background behind them.
          const isAtEdge = x <= 0 || y <= 0 || x + w >= PAGE.width || y + h >= PAGE.height;
          const radius = isAtEdge ? 0 : Math.min(ctx.sizes.corner, 16);
          ctx.pen.add({ ...common, x, y, w, h, cover: true, focus, radius });
        },
      };
    }
    const ratio = ratioOf(file, target, ctx);
    if (!ratio) return emptyBlock();
    return {
      height,
      maxHeight,
      draw: (x, y, w, h) => {
        let area = contain({ x, y, w, h }, ratio);
        if (even) {
          // Same area for every logo, so that a wide one does not look smaller than a square one.
          const side = Math.min(w, h * 2) * 0.55;
          const wanted = Math.sqrt((side * side) / 2 / ratio) * ratio;
          area = contain({ x: x + (w - Math.min(w, wanted)) / 2, y, w: Math.min(w, wanted), h }, ratio);
        }
        ctx.pen.add({ ...common, ...area });
      },
    };
  },
};

/** Photo of a person or, without one, their initials. */
export const portrait: CalculationBlock = {
  about:
    'Photo of a person, or their initials. Settings: size (pixels), square, center, from (prop that holds the person)',
  reads: [],
  measure(input, ctx, width) {
    const {
      size: wanted = 120,
      square,
      center,
    } = input.settings as { size?: number; square?: boolean; center?: boolean };
    const size = Math.min(wanted, width);
    const { photo, name = '' } = sourceOf(input) as { photo?: string; name?: string };
    const { pen, theme, motion, sizes } = ctx;
    const radius = square ? Math.min(sizes.corner, 16) : size / 2;
    return fixedBlock(size, (left, y, w) => {
      const x = center ? left + (w - size) / 2 : left;
      if (photo) {
        const target = pen.address(pathIn(input, 'photo'));
        const area = { x, y, w: size, h: size };
        pen.add({ kind: 'image', target, file: photo, alt: name, ...motion, ...area, cover: true, radius });
        return;
      }
      const words = name.split(/\s+/).filter(Boolean);
      const initials = [words[0], words.length > 1 ? words[words.length - 1] : undefined]
        .map((word) => (word ? String.fromCodePoint(word.codePointAt(0)!).toUpperCase() : ''))
        .join('');
      const text = {
        text: initials,
        size: Math.round(size * 0.34),
        weight: 600,
        color: theme.accentText,
        center: true,
      };
      pen.text(pathIn(input, 'name'), x, y, size, [text], {
        ...motion,
        h: size,
        radius,
        fill: theme.box,
        border: theme.border,
        valign: 'middle',
      });
    });
  },
};

/** A link as a QR code, always dark on white, which is what phones read best. */
export const qr: CalculationBlock = {
  about: 'A QR code. Settings: size (pixels), text (what it opens)',
  reads: [],
  measure({ settings }, ctx) {
    const { size = 72, text } = settings as { size?: number; text?: string };
    if (!text) return null;
    const margin = 6;
    const inner = size - 2 * margin;
    return fixedBlock(size, (x, y) => {
      const { pen, motion } = ctx;
      const plate = polygon([
        [0, 0],
        [size, 0],
        [size, size],
        [0, size],
      ]);
      pen.add({ kind: 'path', ...motion, x, y, w: size, h: size, commands: plate, fill: '#ffffff' });
      const area = { x: x + margin, y: y + margin, w: inner, h: inner };
      pen.add({
        kind: 'path',
        ...motion,
        ...area,
        commands: qrPath(text, inner),
        fill: '#000000',
        alt: text,
      });
    });
  },
};
