/** Turns SVG icons into the few path commands the engine draws in every output. Icons have one color: the one of the slide. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { InputError, type Icon } from '@proscenio/engine';
import svgpath from 'svgpath';

type Attributes = Record<string, string>;
/** Attributes a group passes on to what is inside it. */
const INHERITED = [
  'fill',
  'fill-rule',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'visibility',
];
const GROUPS = ['svg', 'g'];
const IGNORED = ['title', 'desc', 'metadata', 'defs', 'style'];

const numberOf = (attributes: Attributes, name: string) => Number.parseFloat(attributes[name] ?? '0') || 0;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;

/** Every basic shape of SVG as path data. */
const SHAPES: Record<string, (a: Attributes) => string> = {
  path: (a) => a.d ?? '',
  line: (a) => `M${numberOf(a, 'x1')} ${numberOf(a, 'y1')}L${numberOf(a, 'x2')} ${numberOf(a, 'y2')}`,
  polyline: (a) => `M${a.points}`,
  polygon: (a) => `M${a.points}Z`,
  circle: (a) => ellipse(numberOf(a, 'cx'), numberOf(a, 'cy'), numberOf(a, 'r'), numberOf(a, 'r')),
  ellipse: (a) => ellipse(numberOf(a, 'cx'), numberOf(a, 'cy'), numberOf(a, 'rx'), numberOf(a, 'ry')),
  rect: (a) => {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((name) => numberOf(a, name));
    const r = Math.min(numberOf(a, a.rx === undefined ? 'ry' : 'rx'), w / 2, h / 2);
    const corner = (dx: number, dy: number) => (r ? `a${r} ${r} 0 0 1 ${dx} ${dy}` : '');
    return `M${x + r} ${y}h${w - 2 * r}${corner(r, r)}v${h - 2 * r}${corner(-r, r)}h${2 * r - w}${corner(-r, -r)}v${2 * r - h}${corner(r, -r)}Z`;
  },
};

const round = (n: number) => Math.round(n * 100) / 100;

/** Only move, line, cubic curve and close, with absolute positions. */
function simplify(path: ReturnType<typeof svgpath>): string {
  const commands: string[] = [];
  const add = (command: string, ...numbers: number[]) =>
    void commands.push(command + numbers.map(round).join(' '));
  path
    .abs()
    .unshort()
    .unarc()
    .iterate(([command, ...rest], _, x, y) => {
      const n = rest as number[];
      if (command === 'H') add('L', n[0], y);
      else if (command === 'V') add('L', x, n[0]);
      else if (command === 'Q') {
        const third = (from: number, to: number) => from + (2 / 3) * (to - from);
        const [qx, qy, endX, endY] = n;
        add('C', third(x, qx), third(y, qy), third(endX, qx), third(endY, qy), endX, endY);
      } else add(command.toUpperCase(), ...n);
    });
  return commands.join('');
}

const declarationsOf = (css: string): Attributes =>
  Object.fromEntries(
    [...css.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, name, value]) => [
      name,
      value.replace(/!important/, '').trim(),
    ]),
  );

interface StyleRule {
  selector: string;
  declarations: Attributes;
}
/** A selector for a tag, a class or an id, which is all that drawing programs export. */
const SELECTOR = /^(?:\*|[.#]?[\w-]+)$/;
/** Ids win over classes, and classes over tags. */
const weightOf = (selector: string) => (selector.startsWith('#') ? 2 : selector.startsWith('.') ? 1 : 0);

/** The rules of every <style> of the file, from the weakest to the strongest. */
function styleRulesOf(svg: string, refuse: (reason: string) => InputError): StyleRule[] {
  const css = [...svg.matchAll(/<style\b[^>]*>(.*?)<\/style>/gs)]
    .map(([, content]) => content.replace(/<!\[CDATA\[|\]\]>/g, ''))
    .join('\n')
    .replace(/\/\*.*?\*\//gs, '');
  if (css.includes('@'))
    throw refuse('has a style sheet with "@" rules. Export it with presentation attributes');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) =>
    selectors
      .split(',')
      .map((selector) => ({ selector: selector.trim(), declarations: declarationsOf(body) })),
  );
  const unknown = rules.find(({ selector }) => !SELECTOR.test(selector));
  if (unknown)
    throw refuse(`has the style "${unknown.selector}", and only a tag, a class or an id can be read`);
  return rules.sort((a, b) => weightOf(a.selector) - weightOf(b.selector));
}

/** Attributes of an element after its styles, in the order of CSS: attributes, style sheet, own style. */
function attributesOf(tag: string, text: string, rules: readonly StyleRule[]): Attributes {
  const attributes: Attributes = Object.fromEntries(
    [...text.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)].map(([, name, , value]) => [name, value]),
  );
  const classes = (attributes.class ?? '').split(/\s+/).map((name) => `.${name}`);
  const names = ['*', tag, `#${attributes.id}`, ...classes];
  const matching = rules.filter(({ selector }) => names.includes(selector));
  return Object.assign(
    attributes,
    ...matching.map(({ declarations }) => declarations),
    declarationsOf(attributes.style ?? ''),
  ) as Attributes;
}

const opacityOf = (value = '1') => Number.parseFloat(value) / (value.endsWith('%') ? 100 : 1);
const isPainted = (color: string) => color !== 'none' && color !== 'transparent';

export function svgToIcon(svg: string, name: string): Icon {
  const refuse = (reason: string) => new InputError(`icon "${name}": ${reason}`);
  const box = /<svg[^>]*\sviewBox=["']([^"']+)["']/
    .exec(svg)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box?.length !== 4 || !(box[2] > 0 && box[3] > 0)) throw refuse('must be an SVG with a viewBox');
  const [left, top, width, height] = box;
  const size = Math.max(width, height);
  const center = [(size - width) / 2 - left, (size - height) / 2 - top] as const;

  const rules = styleRulesOf(svg.replace(/<!--.*?-->/gs, ''), refuse);
  const shapes: Icon['shapes'] = [];
  const groups: { inherited: Attributes; transforms: string[]; opacity: number }[] = [
    { inherited: {}, transforms: [], opacity: 1 },
  ];
  /** Something invisible is left out. Something see-through cannot be drawn in one solid color. */
  const isVisible = (opacity: number) => {
    if (opacity > 0 && opacity < 1)
      throw refuse('has a see-through shape, and icons have one solid color. Make it opaque or remove it');
    return opacity > 0;
  };
  const visible = svg
    .replace(/<!--.*?-->/gs, '')
    .replace(new RegExp(`<(${IGNORED.join('|')})\\b[^>]*?(?:/>|>.*?</\\1>)`, 'gs'), '');
  for (const [, closing, tag, text, selfClosing] of visible.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const isGroup = GROUPS.includes(tag);
    if (closing) {
      if (isGroup) groups.pop();
      continue;
    }
    if (!isGroup && !Object.hasOwn(SHAPES, tag))
      throw refuse(`has <${tag}>, and only plain shapes can be drawn. Export it as outlines`);
    const parent = groups.at(-1)!;
    const own = attributesOf(tag, text, rules);
    const attributes = { ...parent.inherited, ...own };
    const transforms = own.transform ? [...parent.transforms, own.transform] : parent.transforms;
    const opacity = own.display === 'none' ? 0 : parent.opacity * opacityOf(own.opacity);
    if (isGroup) {
      const passedOn = INHERITED.filter((key) => attributes[key] !== undefined);
      if (!selfClosing)
        groups.push({
          inherited: Object.fromEntries(passedOn.map((key) => [key, attributes[key]])),
          transforms,
          opacity,
        });
      continue;
    }
    if (attributes.visibility === 'hidden' || opacity === 0) continue;
    const placed = svgpath(SHAPES[tag](attributes));
    // The closest transform applies first.
    for (const transform of [...transforms].reverse()) placed.transform(transform);
    const path = simplify(placed.translate(...center));
    if (!path) continue;
    const { fill = 'black', stroke = 'none' } = attributes;
    if (isPainted(fill) && isVisible(opacity * opacityOf(attributes['fill-opacity']))) {
      const evenOdd = attributes['fill-rule'] === 'evenodd' ? { evenOdd: true } : {};
      shapes.push({ path, ...evenOdd });
    }
    if (isPainted(stroke) && isVisible(opacity * opacityOf(attributes['stroke-opacity'])))
      shapes.push({ path, stroke: Number.parseFloat(attributes['stroke-width'] ?? '1') || 1 });
  }
  if (!shapes.length) throw refuse('has nothing to draw');
  return { size, shapes };
}

/** Reads every SVG of a folder. The name of the file is the name of the icon. */
export function readIcons(folder: string): Record<string, Icon> | undefined {
  if (!existsSync(folder)) return undefined;
  const files = readdirSync(folder).filter((file) => file.endsWith('.svg'));
  return Object.fromEntries(
    files.sort().map((file) => {
      const name = basename(file, '.svg');
      return [name, svgToIcon(readFileSync(join(folder, file), 'utf8'), name)];
    }),
  );
}
