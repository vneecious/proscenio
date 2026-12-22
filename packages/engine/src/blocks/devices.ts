import { UNBOUNDED, type LayoutContext } from '../layout/context.js';
import type { Rect } from '../layout/scene.js';
import { polygon } from '../layout/shapes.js';
import type { CalculationBlock } from './block.js';
import { contain } from './picture.js';

type Device = 'phone' | 'tablet' | 'laptop';
interface Screen {
  device: Device;
  file: string;
  alt: string;
  focus?: { x: number; y: number };
}
/** Proportions of the whole device, and how thick its frame is as a share of the width. */
const SHAPES: Record<Device, { ratio: number; frame: number; corner: number }> = {
  phone: { ratio: 0.49, frame: 0.035, corner: 0.13 },
  tablet: { ratio: 0.75, frame: 0.04, corner: 0.06 },
  laptop: { ratio: 1.62, frame: 0.018, corner: 0.022 },
};
/** Of a laptop: how much wider the base is than the lid, and how tall. */
const BASE = { overhang: 0.08, height: 0.035 };
const MINIMUM_HEIGHT = 280;

function drawDevice(screen: Screen, area: Rect, path: string, light: boolean, ctx: LayoutContext): void {
  const { pen, theme, motion } = ctx;
  const { device, file, alt, focus } = screen;
  const { frame, corner } = SHAPES[device];
  const fill = light ? theme.border : theme.tableHeader;
  const isLaptop = device === 'laptop';
  const base = isLaptop ? area.w * BASE.height : 0;
  const side = isLaptop ? area.w * BASE.overhang : 0;
  const lid = { x: area.x + side, y: area.y, w: area.w - 2 * side, h: area.h - base };
  const edge = area.w * frame;
  const radius = area.w * corner;
  pen.text(undefined, lid.x, lid.y, lid.w, [], { ...motion, h: lid.h, fill, radius });
  pen.add({
    kind: 'image',
    target: pen.address(path),
    ...motion,
    ...{ x: lid.x + edge, y: lid.y + edge, w: lid.w - 2 * edge, h: lid.h - 2 * edge },
    ...{ file, alt, focus, cover: true },
    radius: Math.max(0, radius - edge),
  });
  if (!isLaptop) return;
  const taper = base * 0.9;
  pen.add({
    kind: 'path',
    ...motion,
    ...{ x: area.x, y: area.y + area.h - base, w: area.w, h: base },
    commands: polygon([
      [0, 0],
      [area.w, 0],
      [area.w - taper, base],
      [taper, base],
    ]),
    fill: theme.neutral,
  });
}

/** Where each device goes: one in the middle, two of a kind side by side, and a smaller one in front of a bigger one. */
function placeDevices(screens: readonly Screen[], area: Rect): Rect[] {
  const ratios = screens.map(({ device }) => SHAPES[device].ratio);
  if (screens.length === 1) return [contain(area, ratios[0])];
  if (screens[0].device === screens[1].device) {
    const w = (area.w - 28) / 2;
    return [contain({ ...area, w }, ratios[0]), contain({ ...area, x: area.x + w + 28, w }, ratios[1])];
  }
  const big = ratios[0] > ratios[1] ? 0 : 1;
  const back = contain({ ...area, w: area.w * 0.92 }, ratios[big]);
  const h = Math.min(area.h, back.h * 0.82);
  const front = { w: h * ratios[1 - big], h };
  const group = back.w + front.w * 0.35;
  const left = area.x + (area.w - group) / 2;
  const top = back.y;
  const places: Rect[] = [];
  places[big] = { ...back, x: left };
  places[1 - big] = {
    ...front,
    x: left + group - front.w,
    y: Math.min(top + back.h * 0.26, area.y + area.h - h),
  };
  return places;
}

/** One or two screens inside generic devices, drawn with shapes. */
export const devices: CalculationBlock = {
  about: 'Pictures of screens inside a phone, a tablet or a laptop',
  reads: ['screens'],
  measure({ props, pathOf, style }, ctx) {
    const screens = props.screens as Screen[];
    return {
      height: MINIMUM_HEIGHT,
      maxHeight: UNBOUNDED,
      draw: (x, y, w, h) => {
        const places = placeDevices(screens, { x, y, w, h });
        const order = [...screens.keys()].sort((a, b) => places[b].w - places[a].w);
        for (const i of order)
          drawDevice(screens[i], places[i], pathOf(`screens.${i}.file`), style.frame === 'light', ctx);
      },
    };
  },
};
