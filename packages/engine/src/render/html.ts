/** Draws scenes as HTML: animated with reveal.js, or still, with one page per slide, for the PDF. */
import { webFontsUrl, type Brand, type Theme } from '../brand/brand.js';
import { describeAddress } from '../deck/address.js';
import type { Deck } from '../deck/deck.js';
import type { DeckFiles } from '../deck/check.js';
import { assets } from '../generated/assets.js';
import {
  PAGE,
  middleOf,
  type PageBackground,
  type ChartElement,
  type ConnectionElement,
  type ImageElement,
  type LineElement,
  type LogoElement,
  type MarkElement,
  type Motion,
  type PageNumberElement,
  type PathElement,
  type Rect,
  type Scene,
  type SceneElement,
  type TableElement,
  type TextElement,
} from '../layout/scene.js';
import { labelsFor } from '../text/locale.js';
import { lineHeightOf, parseRuns, type Paragraph } from '../text/measure.js';
import { chartSvg, inkOf, type Drills } from './chart-svg.js';
import { embedHtml } from './embed.js';
import { fontFaces } from './fonts.js';
import { imageDataUri } from './image.js';
import { attributes, css, escape, px, round, tag } from './markup.js';

const DRILL_HEADER = 44;

export type HtmlMode =
  /** What the audience sees. */
  | 'present'
  /** The same, plus the speaker notes, in the window that opens with the S key. */
  | 'presenter'
  /** The same as the presenter sees, plus the button to point at something and ask for a change. */
  | 'review'
  /** Every step visible, nothing moving, one page per slide. */
  | 'still';

interface RenderContext {
  deck: Deck;
  scene: Scene;
  brand: Brand;
  language: string;
  files: DeckFiles;
  pageNumber: number;
  images: Map<string, string>;
}

const translucent = (color: string, opacity = 1) =>
  opacity < 1 ? `color-mix(in srgb, ${color} ${round(opacity * 100)}%, transparent)` : color;
const place = ({ x, y, w, h }: Rect) => ({ left: px(x), top: px(y), width: px(w), height: px(h) });

/** Classes and attributes that make an element enter in order, or on a click. */
function motionOf({ step, order }: Motion, ...classes: (string | false | undefined)[]) {
  const names = classes.filter(Boolean);
  if (step !== undefined)
    return { class: [...names, 'fragment', 'rise'].join(' '), 'data-fragment-index': step };
  if (order !== undefined) return { class: [...names, 'enter'].join(' '), 'data-order': order };
  return { class: names.join(' ') };
}
const addressOf = (target: string | undefined, { deck }: RenderContext) =>
  target ? { 'data-target': target, 'data-label': describeAddress(deck, target) } : {};

const richText = (text: string) =>
  parseRuns(text)
    .map((run) => (run.bold ? `<b>${escape(run.text)}</b>` : escape(run.text)))
    .join('')
    .replace(/\n/g, '<br>');

function paragraphHtml(p: Paragraph, isLast: boolean, { role, countUp }: TextElement): string {
  const names = [p.bullet && 'bullet', p.mono && 'mono', p.font === 'heading' && 'heading']
    .filter(Boolean)
    .join(' ');
  const style = css({
    'font-size': px(p.size),
    'line-height': px(lineHeightOf(p)),
    'font-weight': p.weight ?? 400,
    color: p.color,
    'text-align': p.center && 'center',
    'margin-bottom': !isLast && p.gap ? px(p.gap) : undefined,
  });
  const content = p.mono ? escape(p.text) || '&nbsp;' : richText(p.text);
  return tag(role === 'title' ? 'h2' : 'p', { class: names, 'data-count': countUp, style }, content);
}

function textHtml(e: TextElement, ctx: RenderContext): string {
  const style = css({
    ...place(e),
    padding: e.pad.some(Boolean) && e.pad.map(px).join(' '),
    background: e.fill && translucent(e.fill, e.fillOpacity),
    'box-shadow': e.border && `inset 0 0 0 ${px(e.borderWidth ?? 1)} ${e.border}`,
    'border-radius': e.ellipse ? '50%' : e.radius ? px(e.radius) : undefined,
    'justify-content': { middle: 'center', bottom: 'flex-end', top: undefined }[e.valign ?? 'top'],
    'clip-path': e.chevron && 'polygon(0 0,calc(100% - 24px) 0,100% 50%,calc(100% - 24px) 100%,0 100%)',
  });
  const content = e.paragraphs.map((p, i) => paragraphHtml(p, i === e.paragraphs.length - 1, e)).join('');
  return tag(
    'div',
    {
      ...motionOf(e, 'text', e.wipe && 'wipe', e.role === 'draft' && 'draft'),
      style,
      ...addressOf(e.target, ctx),
    },
    content,
  );
}

function pathHtml(e: PathElement, ctx: RenderContext): string {
  const d = e.commands.map(([command, ...numbers]) => command + numbers.map(round).join(' ')).join('');
  const paint = {
    fill: e.fill ?? 'none',
    'fill-opacity': e.fillOpacity,
    'fill-rule': e.evenOdd && 'evenodd',
    stroke: e.stroke,
    'stroke-width': e.stroke && (e.strokeWidth ?? 1),
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
  };
  const label = e.alt ? { role: 'img', 'aria-label': e.alt } : { 'aria-hidden': 'true' };
  const svg = { ...motionOf(e, 'path'), style: css(place(e)), ...label, ...addressOf(e.target, ctx) };
  const [start, end] = [e.commands[0], e.commands[1]];
  if (!e.arrow || start[0] === 'Z' || end[0] !== 'L') return tag('svg', svg, tag('path', { d, ...paint }));
  const line = straightLine({ x: start[1], y: start[2] }, { x: end[1], y: end[2] }, true);
  return tag(
    'svg',
    svg,
    tag('path', { ...paint, d: line.d }) + tag('polygon', { points: line.head, fill: e.stroke }),
  );
}

function lineHtml(e: LineElement): string {
  const isVertical = e.x1 === e.x2;
  const [width, height] = isVertical ? [e.weight, e.y2 - e.y1] : [e.x2 - e.x1, e.weight];
  return tag('i', {
    ...motionOf(e, 'line'),
    style: css({ ...place({ x: e.x1, y: e.y1, w: width, h: height }), background: e.color }),
  });
}

interface XY {
  x: number;
  y: number;
}
/** A line that stops where its arrowhead begins, and the corners of the head. */
export function straightLine(start: XY, end: XY, arrow = false): { d: string; head?: string } {
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const [ux, uy] = [(end.x - start.x) / length, (end.y - start.y) / length];
  const at = (back: number, side: number) =>
    `${round(end.x - ux * back - uy * side)} ${round(end.y - uy * back + ux * side)}`;
  const d = `M${round(start.x)} ${round(start.y)}L${at(arrow ? 8 : 0, 0)}`;
  return { d, head: arrow ? `${at(0, 0)},${at(13, 7)},${at(13, -7)}` : undefined };
}

/** Path between two boxes: a curve between their sides or, with `drop`, an elbow from the bottom to the top. */
export function connectionPath(
  e: ConnectionElement,
  elements: readonly SceneElement[],
): { d: string; head?: string } | null {
  const find = (id: string) =>
    elements.find((other): other is TextElement => other.kind === 'text' && other.id === id);
  const [a, b] = [find(e.from), find(e.to)];
  if (!a || !b) return null;
  if (e.sides) {
    const [start, end] = [middleOf(a, e.sides.from), middleOf(b, e.sides.to)];
    const { d, head } = straightLine(start, end, e.arrow);
    return { d, head };
  }
  const r = round;
  if (e.drop !== undefined) {
    const [x1, y1, x2, y2] = [a.x + a.w / 2, a.y + a.h, b.x + b.w / 2, b.y];
    const end = e.arrow ? y2 - 8 : y2;
    const d =
      Math.abs(x1 - x2) < 1
        ? `M${r(x1)} ${r(y1)}V${r(end)}`
        : `M${r(x1)} ${r(y1)}V${r(y2 - e.drop)}H${r(x2)}V${r(end)}`;
    return {
      d,
      head: e.arrow ? `${r(x2)},${r(y2)} ${r(x2 - 7)},${r(y2 - 13)} ${r(x2 + 7)},${r(y2 - 13)}` : undefined,
    };
  }
  const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2];
  const end = e.arrow ? x2 - 8 : x2;
  const middle = (x1 + end) / 2;
  const d = `M${r(x1)} ${r(y1)}C${r(middle)} ${r(y1)} ${r(middle)} ${r(y2)} ${r(end)} ${r(y2)}`;
  return {
    d,
    head: e.arrow ? `${r(x2)},${r(y2)} ${r(x2 - 13)},${r(y2 - 7)} ${r(x2 - 13)},${r(y2 + 7)}` : undefined,
  };
}

function connectionHtml(e: ConnectionElement, { scene }: RenderContext): string {
  const path = connectionPath(e, scene.elements);
  if (!path) return '';
  const head = path.head ? tag('polygon', { points: path.head, fill: e.color }) : '';
  const svg = { width: PAGE.width, height: PAGE.height, 'aria-hidden': 'true' };
  const motion =
    e.step === undefined ? { class: 'wire' } : { class: 'wire fragment', 'data-fragment-index': e.step };
  return tag(
    'svg',
    { ...motion, ...svg },
    tag('path', { pathLength: 1, d: path.d, fill: 'none', stroke: e.color, 'stroke-width': e.weight }) + head,
  );
}

function tableHtml(e: TableElement, ctx: RenderContext): string {
  const { colors, rules } = e;
  const fillOf = (row: Paragraph[], r: number) => {
    if (r === 0) return colors.headerFill;
    if (e.highlight === r) return colors.accent;
    if (row.length === 1 || (rules === 'zebra' && r % 2 === 1)) return colors.group;
    return undefined;
  };
  const ruleOf = (r: number) => {
    if (r === 0) return colors.headerRule ? { 'border-bottom': `2px solid ${colors.headerRule}` } : {};
    if (rules === 'grid') return { border: `1px solid ${colors.border}` };
    return rules === 'lines' ? { 'border-bottom': `1px solid ${colors.border}` } : {};
  };
  const rows = e.rows.map((row, r) => {
    const cells = row.map((p) => {
      const style = css({
        'font-size': px(p.size),
        'line-height': px(lineHeightOf(p)),
        'font-weight': p.weight,
        color: p.color,
        padding: `0 ${px(e.cellPadding)}`,
        ...ruleOf(r),
      });
      return tag(
        r ? 'td' : 'th',
        { colspan: row.length === 1 ? e.columnWidths.length : undefined, style },
        richText(p.text),
      );
    });
    const address = r ? addressOf(`${e.target}.rows.${r - 1}`, ctx) : {};
    return tag(
      'tr',
      { style: css({ height: px(e.rowHeights[r]), background: fillOf(row, r) }), ...address },
      cells.join(''),
    );
  });
  const columns = e.columnWidths.map((w) => `<col style="width:${px(w)}">`).join('');
  return tag(
    'table',
    { ...motionOf(e, 'table'), style: css({ ...place(e) }), ...addressOf(e.target, ctx) },
    `<colgroup>${columns}</colgroup>${rows.join('')}`,
  );
}

/** A chart and, hidden behind it, one level for each label that has details. */
function chartHtml(e: ChartElement, ctx: RenderContext, isStill: boolean): string {
  const ink = inkOf(e);
  const labels = labelsFor(ctx.language);
  const drills: Drills = new Map(
    isStill ? [] : e.details.map((detail, i) => [detail.label, { opens: String(i), hint: labels.details }]),
  );
  const levels = [tag('div', { class: 'level', 'data-level': 'main' }, chartSvg(e, ink, e.w, e.h, drills))];
  for (const [i, { chart }] of isStill ? [] : e.details.entries()) {
    const back = tag(
      'button',
      {
        class: 'back',
        type: 'button',
        'data-open': 'main',
        style: css({ color: ink.text, 'border-color': ink.border }),
      },
      `<span aria-hidden="true">←</span> ${escape(labels.back)}`,
    );
    const heading = tag('strong', { style: css({ color: ink.text }) }, escape(chart.title));
    levels.push(
      tag(
        'div',
        { class: 'level', 'data-level': i, hidden: true },
        tag('div', { class: 'level-header' }, back + heading) + chartSvg(chart, ink, e.w, e.h - DRILL_HEADER),
      ),
    );
  }
  return tag(
    'div',
    { ...motionOf(e, 'chart'), style: css({ ...place(e) }), ...addressOf(e.target, ctx) },
    levels.join(''),
  );
}

function imageHtml(e: ImageElement, ctx: RenderContext): string {
  let uri = ctx.images.get(e.file);
  if (!uri) ctx.images.set(e.file, (uri = imageDataUri(ctx.files.read(e.file))));
  const style = css({
    ...place(e),
    outline: e.border && `1px solid ${e.border}`,
    'border-radius': e.radius && px(e.radius),
    'object-position': e.focus && `${round(e.focus.x * 100)}% ${round(e.focus.y * 100)}%`,
  });
  return `<img${attributes({ ...motionOf({ order: e.order ?? 0 }, 'image', e.cover && 'cover'), style, src: uri, alt: e.alt || ' ', ...addressOf(e.target, ctx) })}>`;
}

const logoHtml = (e: LogoElement, { scene, brand }: RenderContext) =>
  tag(
    'svg',
    { class: 'logo', style: css(place(e)), role: 'img', 'aria-label': brand.name },
    `<use href="#logo-${scene.theme.logo}"/>`,
  );
function markHtml(e: MarkElement, { scene, brand, images }: RenderContext): string {
  const { [scene.theme.logo]: picture, alt } = brand.marks[e.name];
  // A space keeps it apart from the files of a deck, whose names come from the same map.
  const key = `mark ${e.name} ${scene.theme.logo}`;
  let uri = images.get(key);
  if (!uri) images.set(key, (uri = imageDataUri(picture.bytes)));
  return `<img${attributes({ class: 'image', style: css(place(e)), src: uri, alt })}>`;
}
const pageNumberHtml = (e: PageNumberElement, { pageNumber }: RenderContext) =>
  tag('span', { class: 'page-number', style: css({ ...place(e), color: e.color }) }, String(pageNumber));

function elementHtml(e: SceneElement, ctx: RenderContext, isStill: boolean): string {
  switch (e.kind) {
    case 'text':
      return textHtml(e, ctx);
    case 'line':
      return lineHtml(e);
    case 'path':
      return pathHtml(e, ctx);
    case 'connection':
      return connectionHtml(e, ctx);
    case 'table':
      return tableHtml(e, ctx);
    case 'chart':
      return chartHtml(e, ctx, isStill);
    case 'image':
      return imageHtml(e, ctx);
    case 'embed':
      return tag(
        'div',
        { ...motionOf(e, 'embed'), style: css(place(e)), ...addressOf(e.target, ctx) },
        embedHtml(e, ctx.brand, ctx.scene.theme, isStill),
      );
    case 'logo':
      return logoHtml(e, ctx);
    case 'mark':
      return markHtml(e, ctx);
    case 'pageNumber':
      return pageNumberHtml(e, ctx);
  }
}

/** Colors of the page, from top to bottom. */
export const backgroundColors = (background: PageBackground, theme: Theme): readonly string[] =>
  background === 'accent'
    ? [theme.accentPage]
    : background === 'plain'
      ? theme.background
      : theme.coverBackground;

export const artOf = (background: PageBackground, brand: Brand) =>
  brand.openings[background]?.art ?? brand.art[background as keyof Brand['art']];

/** Background of a page, with the brand artwork. */
export function backgroundHtml(background: PageBackground, theme: Theme, brand: Brand): string {
  const colors = backgroundColors(background, theme);
  const fill = colors.length > 1 ? `linear-gradient(180deg,${colors.join(',')})` : colors[0];
  const page = tag('div', { class: 'background', style: css({ background: fill }) });
  const art = artOf(background, brand);
  if (!art) return page;
  if (art.type === 'image') {
    const type = /\.png$/i.test(art.file) ? 'png' : 'jpeg';
    return `${page}<img${attributes({ class: 'art', alt: ' ', style: css(place(art)), src: `data:image/${type};base64,${brand.assets.base64(art.file)}` })}>`;
  }
  const colorOf = (name: string | undefined) =>
    name === undefined ? undefined : String(theme[name as keyof Omit<Theme, 'onCover'>] ?? name);
  const shapes = art.shapes.map((s) => {
    const paint = {
      fill: colorOf(s.color) ?? 'none',
      opacity: s.opacity ?? 1,
      stroke: colorOf(s.stroke),
      'stroke-width': s.stroke && (s.strokeWidth ?? 2),
    };
    if (s.kind === 'circle') return tag('circle', { cx: s.x, cy: s.y, r: s.r, ...paint });
    return s.kind === 'polygon'
      ? tag('polygon', { points: s.points.join(' '), ...paint })
      : tag('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: s.radius, ...paint });
  });
  return (
    page +
    tag(
      'svg',
      { class: 'art', width: PAGE.width, height: PAGE.height, 'aria-hidden': 'true' },
      shapes.join(''),
    )
  );
}

/** Fonts and colors of the brand, as CSS. */
export function brandCss(brand: Brand, theme: Theme): string {
  const { family, heading = family, mono } = brand.fonts;
  const variables = css({
    '--font': `"${family}",Arial,sans-serif`,
    '--font-heading': `"${heading}",Arial,sans-serif`,
    '--font-mono': `"${mono}",Consolas,monospace`,
    '--accent': theme.accent,
    '--on-accent': theme.onAccent,
  });
  return `${fontFaces(brand)}:root{${variables}}`;
}

/** The logo as symbols, so that each use costs a few bytes. */
function logoSymbols({ logo, assets: files }: Brand): string {
  if (!logo) return '';
  const symbols = (['onDark', 'onLight'] as const).map((version) => {
    const svg = files.text(logo[version]);
    const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? '';
    const fill = /<svg[^>]*?\sfill="([^"]+)"/.exec(svg)?.[1];
    const content = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'));
    return tag('symbol', { id: `logo-${version}`, viewBox, fill }, content);
  });
  return `<svg width="0" height="0" style="position:absolute">${symbols.join('')}</svg>`;
}

/** A closing tag inside the code would end the script early. */
const script = (code: string) => `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`;

export interface HtmlInput {
  deck: Deck;
  scenes: readonly Scene[];
  brand: Brand;
  files: DeckFiles;
  mode?: HtmlMode;
}

const notesHtml = (notes: string): string => escape(notes).replace(/\r?\n/g, '<br>');

/** A complete, self-contained document: fonts, pictures and code go inside. */
export function renderHtml({ deck, scenes, brand, files, mode = 'present' }: HtmlInput): string {
  const isStill = mode === 'still';
  const hasNotes = mode === 'presenter' || mode === 'review';
  const language = deck.language ?? brand.language;
  const images = new Map<string, string>();
  const sections = scenes.map((scene, i) => {
    const ctx: RenderContext = { deck, scene, brand, language, files, images, pageNumber: i + 1 };
    const notes = hasNotes && scene.notes ? tag('aside', { class: 'notes' }, notesHtml(scene.notes)) : '';
    const content = scene.elements.map((e) => elementHtml(e, ctx, isStill)).join('');
    return tag(
      'section',
      { class: 'slide', 'data-id': scene.id, 'data-card': scene.card, 'aria-label': `Slide ${i + 1}` },
      backgroundHtml(scene.background, scene.theme, brand) + content + notes,
    );
  });
  const fontsUrl = webFontsUrl(brand);
  const styles = [
    brandCss(brand, scenes[0].theme),
    isStill ? '' : assets.revealCss,
    assets.slidesCss,
    mode === 'review' ? assets.reviewCss : '',
  ];
  const scripts = {
    still: [assets.inspectJs],
    present: [assets.revealJs, assets.presentJs],
    presenter: [assets.revealJs, assets.revealNotesJs, assets.presentJs],
    review: [assets.revealJs, assets.revealNotesJs, assets.presentJs, assets.reviewJs],
  }[mode];
  return `<!DOCTYPE html>
<html lang="${escape(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(deck.title)}</title>${fontsUrl ? `<link rel="stylesheet" href="${escape(fontsUrl)}">` : ''}
<style>${styles.join('\n')}</style></head>
<body class="${isStill ? 'still' : 'present'}" style="background:${scenes[0].theme.coverBackground[2]}">
${logoSymbols(brand)}
${isStill ? sections.join('\n') : `<div class="reveal"><div class="slides">${sections.join('\n')}</div></div>`}
${scripts.map(script).join('\n')}
</body></html>`;
}

/** A page with only a background, to be turned into a picture for PowerPoint. */
export const backgroundPage = (background: PageBackground, theme: Theme, brand: Brand): string =>
  `<!DOCTYPE html><meta charset="utf-8"><style>${brandCss(brand, theme)}*{margin:0}body{width:${PAGE.width}px;height:${PAGE.height}px;overflow:hidden;position:relative}.background,.art{position:absolute}.background{inset:0}svg.art{left:0;top:0}</style>${backgroundHtml(background, theme, brand)}`;

/** A page with only the logo, for the same reason. */
export const logoPage = (svg: string, width: number, height: number): string =>
  `<!DOCTYPE html><style>*{margin:0}svg{width:${width}px;height:${height}px;display:block}</style>${svg}`;
