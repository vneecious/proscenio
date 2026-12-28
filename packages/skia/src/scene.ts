/** Draws the elements of a scene on a canvas. The positions come from the scene, as in every other output. */
import { loadImage, Path2D, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import {
  artOf,
  backgroundColors,
  connectionPath,
  InputError,
  PAGE,
  standaloneSvg,
  straightLine,
  type Brand,
  type Drawing,
  type EmbedElement,
  type ImageElement,
  type PageBackground,
  type PathElement,
  type Rect,
  type Scene,
  type SceneElement,
  type TableElement,
  type TextElement,
  type Theme,
} from '@proscenio/engine';
import { describeChart, drawChart } from './chart.js';
import { baselineOf, familiesOf, type Families } from './fonts.js';
import { cutsText, drawSvg } from './svg.js';
import { mark, type Tag } from './tags.js';
import { drawText, layOutText, plainText } from './text.js';

/** The same distances as `slides.css`. */
const BULLET = { indent: 22, x: 6, y: 0.56, radius: 3 };
const CHEVRON = 24;
const HEADER_LINE = 2;
const SPACING = { title: -0.022, count: -0.035, body: -0.005 };
/** Pixels of a picture for each pixel of the page. Sharp on paper too. */
const PICTURE_SCALE = 3;
const FULL_TURN = Math.PI * 2;

/** What every page of a file shares. */
export class Studio {
  readonly families: Families;
  readonly overflowing = new Set<string>();
  private readonly images = new Map<string, Promise<Image>>();

  constructor(
    readonly brand: Brand,
    readonly files?: Drawing['files'],
  ) {
    this.families = familiesOf(brand);
  }

  /** Reads each picture once. A kind and a name, because a deck and a brand can have files with the same name. */
  image(kind: string, name: string, read: () => Uint8Array): Promise<Image> {
    const key = `${kind} ${name}`;
    let image = this.images.get(key);
    if (!image) this.images.set(key, (image = loadImage(read())));
    return image;
  }
}

interface Page {
  ctx: SKRSContext2D;
  studio: Studio;
  scene: Scene;
  number: number;
  tag: (tag: Tag) => void;
}

/** `tags` gets what each part of the page is, for a PDF. */
export async function drawScene(
  ctx: SKRSContext2D,
  studio: Studio,
  scene: Scene,
  number: number,
  tags: Tag[],
): Promise<void> {
  const page: Page = { ctx, studio, scene, number, tag: (tag) => mark(ctx, tags, tag) };
  page.tag({ type: 'Artifact' });
  await drawBackground(ctx, studio, scene.background, scene.theme);
  for (const e of scene.elements) {
    const alt = describe(e, page);
    page.tag(alt ? { type: 'Figure', alt } : { type: 'Artifact' });
    await drawElement(e, page);
  }
}

/** Puts the texts in their boxes only to see if they fit. The studio keeps the ones that do not. */
export function measureTexts(ctx: SKRSContext2D, studio: Studio, scene: Scene): void {
  const page: Page = { ctx, studio, scene, number: 0, tag: () => undefined };
  for (const e of scene.elements) {
    if (e.kind === 'text') drawBox(e, page);
    if (e.kind === 'table') drawTable(e, page);
    if (e.kind === 'embed' && e.format === 'svg') {
      const { brand } = studio;
      const isCut = readEmbed(e, () => cutsText(standaloneSvg(e, brand, scene.theme), brand));
      if (isCut) studio.overflowing.add(e.target ?? scene.id);
    }
  }
}

/** What a picture shows, or nothing when it is only for the eyes or has texts of its own. */
function describe(e: SceneElement, { studio: { brand } }: Page): string | undefined {
  switch (e.kind) {
    case 'chart':
      return describeChart(e);
    case 'logo':
      return brand.name;
    case 'mark':
      return brand.marks[e.name].alt;
    case 'image':
    case 'embed':
    case 'path':
      return e.alt;
    default:
      return undefined;
  }
}

async function drawElement(e: SceneElement, page: Page): Promise<void> {
  const { ctx, studio, scene } = page;
  const { brand } = studio;
  switch (e.kind) {
    case 'text':
      return void drawBox(e, page);
    case 'table':
      return void drawTable(e, page);
    case 'chart':
      return void drawChart(ctx, e, studio.families);
    case 'path':
      return void drawPath(ctx, e);
    case 'line': {
      const [w, h] = e.x1 === e.x2 ? [e.weight, e.y2 - e.y1] : [e.x2 - e.x1, e.weight];
      ctx.fillStyle = e.color;
      return void ctx.fillRect(e.x1, e.y1, w, h);
    }
    case 'connection': {
      const path = connectionPath(e, scene.elements);
      if (path) drawArrow(ctx, path, e.color, e.weight);
      return;
    }
    case 'image':
      return void drawImage(ctx, e, await studio.image('deck', e.file, () => studio.files!.read(e.file)));
    case 'mark': {
      const version = scene.theme.logo;
      const read = () => brand.marks[e.name][version].bytes;
      ctx.drawImage(await studio.image('mark', `${e.name} ${version}`, read), e.x, e.y, e.w, e.h);
      return;
    }
    case 'logo': {
      const version = scene.theme.logo;
      const width = PAGE.width;
      const read = () => drawSvg(brand.assets.text(brand.logo![version]), width, brand);
      ctx.drawImage(await studio.image('logo', version, read), e.x, e.y, e.w, e.h);
      return;
    }
    case 'embed': {
      const picture = drawEmbedded(e, scene.theme, brand, e.w * PICTURE_SCALE);
      return void drawContained(ctx, await loadImage(picture), e);
    }
    case 'pageNumber': {
      const typeface = { family: studio.families.body, size: 13, weight: 400 };
      const text = String(page.number);
      const baseline = baselineOf(ctx, typeface, e.h);
      page.tag({ type: 'P', text });
      ctx.fillStyle = e.color;
      ctx.fillText(text, e.x + e.w - ctx.measureText(text).width, e.y + baseline);
      return;
    }
  }
}

/** The SVG of an embed as a picture. */
export function drawEmbedded(e: EmbedElement, theme: Theme, brand: Brand, width: number): Uint8Array {
  return readEmbed(e, () => drawSvg(standaloneSvg(e, brand, theme), width, brand));
}

function readEmbed<Result>(e: EmbedElement, read: () => Result): Result {
  try {
    return read();
  } catch (error) {
    throw new InputError(`the drawing "${e.alt}" cannot be read: ${(error as Error).message}`);
  }
}

export async function drawBackground(
  ctx: SKRSContext2D,
  studio: Studio,
  background: PageBackground,
  theme: Theme,
): Promise<void> {
  const colors = backgroundColors(background, theme);
  const gradient = ctx.createLinearGradient(0, 0, 0, PAGE.height);
  colors.forEach((color, i) => gradient.addColorStop(i / Math.max(1, colors.length - 1), color));
  ctx.fillStyle = new Set(colors).size > 1 ? gradient : colors[0];
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);

  const { brand } = studio;
  const art = artOf(background, brand);
  if (!art) return;
  if (art.type === 'image') {
    const read = () => Buffer.from(brand.assets.base64(art.file), 'base64');
    // A hair larger, or the rounding of a PDF could leave the last line of the page without it.
    ctx.drawImage(await studio.image('art', art.file, read), art.x, art.y, art.w + 1e-3, art.h + 1e-3);
    return;
  }
  const colorOf = (name: string) => String(theme[name as keyof Omit<Theme, 'onCover'>] ?? name);
  for (const shape of art.shapes) {
    const path = new Path2D();
    if (shape.kind === 'circle') path.arc(shape.x, shape.y, shape.r, 0, FULL_TURN);
    else if (shape.kind === 'polygon') path.addPath(new Path2D(`M${shape.points.join(' ')}Z`));
    else path.roundRect(shape.x, shape.y, shape.w, shape.h, shape.radius ?? 0);
    ctx.save();
    ctx.globalAlpha = shape.opacity ?? 1;
    if (shape.color) {
      ctx.fillStyle = colorOf(shape.color);
      ctx.fill(path);
    }
    if (shape.stroke) {
      ctx.strokeStyle = colorOf(shape.stroke);
      ctx.lineWidth = shape.strokeWidth ?? 2;
      ctx.stroke(path);
    }
    ctx.restore();
  }
}

function drawBox(e: TextElement, { ctx, studio, scene, tag }: Page): void {
  ctx.save();
  if (e.chevron) {
    const [right, middle] = [e.x + e.w, e.y + e.h / 2];
    const corners = [
      e.x,
      e.y,
      right - CHEVRON,
      e.y,
      right,
      middle,
      right - CHEVRON,
      e.y + e.h,
      e.x,
      e.y + e.h,
    ];
    ctx.clip(new Path2D(`M${corners.join(' ')}Z`));
  }
  if (e.fill) {
    ctx.save();
    ctx.globalAlpha = e.fillOpacity ?? 1;
    ctx.fillStyle = e.fill;
    ctx.fill(outlineOf(e));
    ctx.restore();
  }
  if (e.border) {
    ctx.strokeStyle = e.border;
    ctx.lineWidth = e.borderWidth ?? 1;
    // The border of the HTML is inside the box.
    ctx.stroke(outlineOf(e, ctx.lineWidth / 2));
  }

  const [top, right, bottom, left] = e.pad;
  const width = e.w - left - right;
  const isTitle = e.role === 'title';
  const isCount = Boolean(e.countUp);
  const layouts = e.paragraphs.map((paragraph) => {
    const isHeading = isTitle || paragraph.font === 'heading';
    const spacing = paragraph.mono ? 0 : SPACING[isCount ? 'count' : isHeading ? 'title' : 'body'];
    return layOutText(
      ctx,
      isTitle ? { ...paragraph, font: 'heading' } : paragraph,
      width - (paragraph.bullet ? BULLET.indent : 0),
      { families: studio.families, spacing, isSingleLine: isCount },
    );
  });
  const gapAfter = (i: number) => (i < layouts.length - 1 ? (e.paragraphs[i].gap ?? 0) : 0);
  const height = layouts.reduce((total, layout, i) => total + layout.height + gapAfter(i), 0);
  const room = e.h - top - bottom;
  // The same tolerance as in client/inspect.ts.
  const tolerance = Math.max(2, ...e.paragraphs.map(({ size }) => size * 0.25));
  const isTooWide = layouts.some(({ lines, paragraph }) =>
    lines.some((line) => line.width > width - (paragraph.bullet ? BULLET.indent : 0) + right + 2),
  );
  if (height > room + bottom + tolerance || isTooWide) studio.overflowing.add(e.target ?? scene.id);

  let y = e.y + top + { top: 0, middle: (room - height) / 2, bottom: room - height }[e.valign ?? 'top'];
  layouts.forEach((layout, i) => {
    const { paragraph } = layout;
    const indent = paragraph.bullet ? BULLET.indent : 0;
    const x = e.x + left;
    if (paragraph.bullet) {
      const dot = new Path2D();
      dot.arc(x + BULLET.x, y + paragraph.size * BULLET.y + BULLET.radius, BULLET.radius, 0, FULL_TURN);
      ctx.fillStyle = paragraph.color;
      ctx.fill(dot);
    }
    tag({ type: isTitle ? 'H2' : 'P', text: plainText(paragraph) });
    drawText(ctx, layout, x + indent, y, width - indent);
    tag({ type: 'Artifact' });
    y += layout.height + gapAfter(i);
  });
  ctx.restore();
}

function outlineOf({ x, y, w, h, radius = 0, ellipse }: TextElement, inset = 0): Path2D {
  const path = new Path2D();
  if (ellipse) path.ellipse(x + w / 2, y + h / 2, w / 2 - inset, h / 2 - inset, 0, 0, FULL_TURN);
  else {
    const corner = Math.max(0, Math.min(radius, w / 2, h / 2) - inset);
    path.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, corner);
  }
  return path;
}

function drawTable(e: TableElement, { ctx, studio, tag }: Page): void {
  const { colors, rules } = e;
  const total = e.columnWidths.reduce((sum, width) => sum + width, 0);
  const scale = e.w / total;
  let y = e.y;
  e.rows.forEach((row, r) => {
    const height = e.rowHeights[r];
    const isGroup = row.length === 1 || (rules === 'zebra' && r % 2 === 1);
    const fill =
      r === 0 ? colors.headerFill : e.highlight === r ? colors.accent : isGroup ? colors.group : undefined;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(e.x, y, e.w, height);
    }
    let x = e.x;
    row.forEach((cell, c) => {
      const width = (row.length === 1 ? total : e.columnWidths[c]) * scale;
      const room = width - e.cellPadding * 2;
      const paragraph = { ...cell, weight: cell.weight ?? (r ? 400 : 700), center: false };
      const layout = layOutText(ctx, paragraph, room, { families: studio.families });
      if (layout.height > height + 3) studio.overflowing.add(e.target ?? '');
      tag({ type: r ? 'TD' : 'TH', text: plainText(cell), table: e, row: r });
      // The first row gives half of the line of the header to it.
      const line = r === 1 && colors.headerRule ? HEADER_LINE / 2 : 0;
      drawText(ctx, layout, x + e.cellPadding, y + line + (height - line - layout.height) / 2, room);
      tag({ type: 'Artifact' });
      if (r && rules === 'grid') {
        ctx.strokeStyle = colors.border;
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, width, height);
      }
      x += width;
    });
    y += height;
  });

  // Lines go over the fill of both rows, because they are on the edge between them.
  y = e.y;
  e.rowHeights.forEach((height, r) => {
    y += height;
    const [weight, color] =
      r === 0 ? [HEADER_LINE, colors.headerRule] : [1, rules === 'lines' ? colors.border : undefined];
    if (!color) return;
    ctx.fillStyle = color;
    ctx.fillRect(e.x, y - weight / 2, e.w, weight);
  });
}

function drawPath(ctx: SKRSContext2D, e: PathElement): void {
  ctx.save();
  ctx.translate(e.x, e.y);
  const [start, end] = e.commands;
  if (e.arrow && e.stroke && start[0] !== 'Z' && end[0] === 'L') {
    const line = straightLine({ x: start[1], y: start[2] }, { x: end[1], y: end[2] }, true);
    ctx.lineCap = 'round';
    drawArrow(ctx, line, e.stroke, e.strokeWidth ?? 1);
  } else {
    const path = new Path2D(e.commands.map(([command, ...numbers]) => command + numbers.join(' ')).join(''));
    if (e.fill) {
      ctx.save();
      ctx.globalAlpha = e.fillOpacity ?? 1;
      ctx.fillStyle = e.fill;
      ctx.fill(path, e.evenOdd ? 'evenodd' : 'nonzero');
      ctx.restore();
    }
    if (e.stroke) {
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = e.strokeWidth ?? 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

/** `head` has the corners of the arrowhead. */
function drawArrow(
  ctx: SKRSContext2D,
  path: { d: string; head?: string },
  color: string,
  weight: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke(new Path2D(path.d));
  if (!path.head) return;
  ctx.fillStyle = color;
  ctx.fill(new Path2D(`M${path.head.replaceAll(',', ' ')}Z`));
}

function drawImage(ctx: SKRSContext2D, e: ImageElement, image: Image): void {
  ctx.save();
  const outline = (outset = 0) => {
    const path = new Path2D();
    const corner = Math.min(e.radius ?? 0, e.w / 2, e.h / 2);
    path.roundRect(e.x - outset, e.y - outset, e.w + outset * 2, e.h + outset * 2, corner && corner + outset);
    return path;
  };
  if (e.radius) ctx.clip(outline());
  if (e.cover) {
    const scale = Math.max(e.w / image.width, e.h / image.height);
    const [w, h] = [e.w / scale, e.h / scale];
    const { x, y } = e.focus ?? { x: 0.5, y: 0.5 };
    ctx.drawImage(image, (image.width - w) * x, (image.height - h) * y, w, h, e.x, e.y, e.w, e.h);
  } else ctx.drawImage(image, e.x, e.y, e.w, e.h);
  ctx.restore();
  if (!e.border) return;
  ctx.strokeStyle = e.border;
  ctx.lineWidth = 1;
  ctx.stroke(outline(0.5));
}

/** As large as it fits, in the middle, which is what an SVG does with its own proportions. */
export function drawContained(ctx: SKRSContext2D, image: Image, area: Rect): void {
  const scale = Math.min(area.w / image.width, area.h / image.height);
  const [w, h] = [image.width * scale, image.height * scale];
  ctx.drawImage(image, area.x + (area.w - w) / 2, area.y + (area.h - h) / 2, w, h);
}
