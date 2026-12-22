/** Small color toolkit: mixing, luminance and legibility (WCAG contrast). Colors are always "#rrggbb". */

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const channel = (v: number): string =>
  Math.round(Math.min(255, Math.max(0, v)))
    .toString(16)
    .padStart(2, '0');

/** Mixes `b` into `a`, from 0 (only a) to 1 (only b). */
export function mix(a: string, b: string, amount: number): string {
  const target = toRgb(b);
  return `#${toRgb(a)
    .map((v, i) => channel(v + (target[i] - v) * amount))
    .join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Darkens or lightens a color until text in it is legible on the background. */
export function legibleOn(color: string, background: string, minimum = 4.5): string {
  const target = luminance(background) > 0.35 ? '#000000' : '#ffffff';
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(color, target, step / 20);
    if (contrast(candidate, background) >= minimum) return candidate;
  }
  return target;
}

/** Colors that tell series apart: the ones the brand chose, then derived ones it did not already use. */
export function seriesColors(chosen: readonly string[], derived: readonly string[]): string[] {
  const used = new Set(chosen.map((color) => color.toLowerCase()));
  const rest = [...derived.slice(chosen.length), ...derived.slice(0, chosen.length)];
  return [...chosen, ...rest.filter((color) => !used.has(color.toLowerCase()))].slice(0, derived.length);
}

/** Best text color, light or dark, over a background. */
export const textOn = (background: string, dark = '#0b0f14'): string =>
  contrast('#ffffff', background) >= contrast(dark, background) ? '#ffffff' : dark;
