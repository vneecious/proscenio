/** Connectors glued to the boxes they join. PptxGenJS does not have them, so their XML is written here. */
import { middleOf, type ConnectionElement, type Rect, type Side } from '../../layout/scene.js';
import { emu, hex } from './units.js';

/** Connection sites, by the numbers PowerPoint gives them. An ellipse also has one between each two sides. */
const SITES: Record<Side, number> = { top: 0, left: 1, bottom: 2, right: 3 };
const siteOf = ({ isEllipse }: Glued, side: Side): number => SITES[side] * (isEllipse ? 2 : 1);

export interface Glued {
  box: Rect;
  isEllipse: boolean;
  shapeId: number;
}
interface Geometry {
  /** Attributes of the transform: rotation and flips. */
  transform: string;
  x: number;
  y: number;
  width: number;
  height: number;
  preset: string;
  adjust?: number;
}

function straight(a: Rect, b: Rect, sides: { from: Side; to: Side }): Geometry {
  const [start, end] = [middleOf(a, sides.from), middleOf(b, sides.to)];
  return {
    transform: (end.x < start.x ? ' flipH="1"' : '') + (end.y < start.y ? ' flipV="1"' : ''),
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
    preset: 'straightConnector1',
  };
}

function sideways(a: Rect, b: Rect): Geometry {
  const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2];
  const isStraight = Math.abs(y1 - y2) < 1;
  return {
    transform: y2 < y1 && !isStraight ? ' flipV="1"' : '',
    x: x1,
    y: Math.min(y1, y2),
    width: x2 - x1,
    height: isStraight ? 0 : Math.abs(y2 - y1),
    preset: isStraight ? 'straightConnector1' : 'curvedConnector3',
  };
}

function downwards(a: Rect, b: Rect, drop: number): Geometry {
  const [x1, y1, x2] = [a.x + a.w / 2, a.y + a.h, b.x + b.w / 2];
  const [width, height] = [Math.abs(x2 - x1), b.y - y1];
  if (width < 1) return { transform: '', x: x1, y: y1, width: 0, height, preset: 'straightConnector1' };
  // Office stores a vertical elbow as a horizontal one, rotated: width and height trade places around the center.
  const [cx, cy] = [(x1 + x2) / 2, y1 + height / 2];
  return {
    transform: x2 > x1 ? ' rot="16200000" flipH="1"' : ' rot="5400000"',
    x: cx - height / 2,
    y: cy - width / 2,
    width: height,
    height: width,
    preset: 'bentConnector3',
    adjust: Math.round(((height - drop) / height) * 100_000),
  };
}

export function connectorXml(e: ConnectionElement, from: Glued, to: Glued, id: number, name: string): string {
  const isDown = e.drop !== undefined;
  const sides: { from: Side; to: Side } =
    e.sides ?? (isDown ? { from: 'bottom', to: 'top' } : { from: 'right', to: 'left' });
  const g = e.sides
    ? straight(from.box, to.box, e.sides)
    : isDown
      ? downwards(from.box, to.box, e.drop!)
      : sideways(from.box, to.box);
  const adjust =
    g.adjust === undefined ? '<a:avLst/>' : `<a:avLst><a:gd name="adj1" fmla="val ${g.adjust}"/></a:avLst>`;
  return (
    `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvCxnSpPr>` +
    `<a:stCxn id="${from.shapeId}" idx="${siteOf(from, sides.from)}"/><a:endCxn id="${to.shapeId}" idx="${siteOf(to, sides.to)}"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr>` +
    `<p:spPr><a:xfrm${g.transform}><a:off x="${emu(g.x)}" y="${emu(g.y)}"/><a:ext cx="${emu(g.width)}" cy="${emu(g.height)}"/></a:xfrm>` +
    `<a:prstGeom prst="${g.preset}">${adjust}</a:prstGeom>` +
    `<a:ln w="${emu(e.weight * 0.8)}"><a:solidFill><a:srgbClr val="${hex(e.color)}"/></a:solidFill>${e.arrow ? '<a:tailEnd type="triangle"/>' : ''}</a:ln>` +
    `</p:spPr></p:cxnSp>`
  );
}
