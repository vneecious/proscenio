/** Draws each element of a scene as a native PowerPoint object, so that people can keep editing it. */
import type { Brand } from '../../brand/brand.js';
import type {
  ChartElement,
  ImageElement,
  LineElement,
  PageNumberElement,
  PathElement,
  Rect,
  TableElement,
  TextElement,
} from '../../layout/scene.js';
import { excelFormat, formatValue } from '../../text/locale.js';
import { lineHeightOf, parseRuns, type Paragraph } from '../../text/measure.js';
import type { ImageSize } from '../image.js';
import type {
  Border,
  ChartOptions,
  Pptx,
  PptxSlide,
  ShapeOptions,
  ShapePoint,
  TableRow,
  TextRun,
} from './pptxgen.js';
import { hex, inches, points } from './units.js';

export type OfficeFonts = Pick<Brand['fonts'], 'office' | 'officeHeading' | 'officeMono'>;

/** Name of the title placeholder in every master. */
export const TITLE_PLACEHOLDER = 'title';
export const areaOf = ({ x, y, w, h }: Rect) => ({ x: inches(x), y: inches(y), w: inches(w), h: inches(h) });

function textRuns(paragraphs: readonly Paragraph[], fonts: OfficeFonts): TextRun[] {
  return paragraphs.flatMap((p, i) => {
    const isLast = i === paragraphs.length - 1;
    const pieces = p.mono
      ? [{ text: p.text || ' ', bold: false, breaks: false }]
      : parseRuns(p.text).flatMap((run) =>
          run.text.split('\n').map((text, line) => ({ text, bold: run.bold, breaks: line > 0 })),
        );
    return pieces.map(({ text, bold, breaks }, n): TextRun => ({
      text,
      options: {
        fontFace: p.mono ? fonts.officeMono : p.font === 'heading' ? fonts.officeHeading : fonts.office,
        fontSize: points(p.size),
        bold: bold || (p.weight ?? 400) >= 600,
        color: hex(p.color),
        lineSpacing: points(lineHeightOf(p)),
        paraSpaceAfter: p.gap && !isLast ? points(p.gap) : 0,
        ...(p.center ? { align: 'center' as const } : {}),
        ...(breaks ? { softBreakBefore: true } : {}),
        ...(p.bullet ? { bullet: { characterCode: '2022', indent: 16 } } : {}),
        ...(n === pieces.length - 1 && !isLast ? { breakLine: true } : {}),
      },
    }));
  });
}

export function addText(
  pptx: Pptx,
  slide: PptxSlide,
  e: TextElement,
  name: string,
  fonts: OfficeFonts,
  isTitle: boolean,
): void {
  const [top, right, bottom, left] = e.pad;
  const shape = e.chevron
    ? pptx.ShapeType.homePlate
    : e.ellipse
      ? pptx.ShapeType.ellipse
      : e.radius
        ? pptx.ShapeType.roundRect
        : pptx.ShapeType.rect;
  const looks = {
    ...areaOf(e),
    objectName: name,
    ...(e.fill ? { fill: { color: hex(e.fill), transparency: transparencyOf(e.fillOpacity) } } : {}),
    ...(e.border ? { line: { color: hex(e.border), width: points(e.borderWidth ?? 1) } } : {}),
    ...(e.radius ? { rectRadius: inches(Math.min(e.radius, e.h / 2)) } : {}),
  };
  if (!e.paragraphs.length) {
    slide.addShape(shape, looks);
    return;
  }
  slide.addText(textRuns(e.paragraphs, fonts), {
    ...looks,
    ...(e.fill || e.border ? { shape } : {}),
    // PptxGenJS takes the margins as left, right, bottom, top.
    margin: [left, right, bottom, top].map(points) as [number, number, number, number],
    valign: e.valign ?? 'top',
    align: 'left',
    fit: 'none',
    ...(isTitle ? { placeholder: TITLE_PLACEHOLDER } : {}),
  });
}

const transparencyOf = (opacity = 1): number => Math.round((1 - opacity) * 100);

/** Missing from the types of the library, which does write it. */
const CUSTOM_SHAPE = 'custGeom' as Parameters<PptxSlide['addShape']>[0];

/** A custom shape, whose points people can edit in PowerPoint. */
export function addPath(slide: PptxSlide, e: PathElement, name: string): void {
  const outline = e.commands.map((command): ShapePoint => {
    if (command[0] === 'Z') return { close: true };
    if (command[0] !== 'C')
      return { x: inches(command[1]), y: inches(command[2]), moveTo: command[0] === 'M' };
    const [, x1, y1, x2, y2, x, y] = command.map(Number).map(inches);
    return { x, y, curve: { type: 'cubic', x1, y1, x2, y2 } };
  });
  slide.addShape(CUSTOM_SHAPE, {
    ...areaOf(e),
    points: outline,
    objectName: name,
    altText: e.alt,
    ...(e.fill ? { fill: { color: hex(e.fill), transparency: transparencyOf(e.fillOpacity) } } : {}),
    ...(e.stroke
      ? {
          line: {
            color: hex(e.stroke),
            width: points(e.strokeWidth ?? 1),
            ...(e.arrow ? { endArrowType: 'triangle' as const } : {}),
          },
        }
      : {}),
  } as ShapeOptions);
}
export function addLine(pptx: Pptx, slide: PptxSlide, e: LineElement, name: string): void {
  slide.addShape(pptx.ShapeType.line, {
    ...areaOf({ x: e.x1, y: e.y1, w: e.x2 - e.x1, h: e.y2 - e.y1 }),
    line: { color: hex(e.color), width: points(e.weight) },
    objectName: name,
  });
}

export function addTable(slide: PptxSlide, e: TableElement, name: string, fonts: OfficeFonts): void {
  const { colors, rules, highlight } = e;
  const none: Border = { type: 'none' };
  const solid = (color: string, pt = 0.75): Border => ({ type: 'solid', pt, color: hex(color) });
  const fillOf = (row: Paragraph[], r: number) => {
    if (r === 0) return colors.headerFill;
    if (highlight === r) return colors.accent;
    return row.length === 1 || (rules === 'zebra' && r % 2 === 1) ? colors.group : undefined;
  };
  const borderOf = (r: number): [Border, Border, Border, Border] => {
    if (r === 0) return [none, none, colors.headerRule ? solid(colors.headerRule, 1.5) : none, none];
    if (rules === 'grid')
      return [solid(colors.border), solid(colors.border), solid(colors.border), solid(colors.border)];
    return [none, none, rules === 'lines' ? solid(colors.border) : none, none];
  };
  const sidePadding = points(e.cellPadding);
  const rows = e.rows.map((row, r): TableRow => {
    const fill = fillOf(row, r);
    return row.map((p) => ({
      text: textRuns([p], fonts),
      options: {
        valign: 'middle',
        margin: [4, sidePadding, 4, sidePadding].map((pt) => pt / 72) as [number, number, number, number],
        border: borderOf(r),
        ...(row.length === 1 ? { colspan: e.columnWidths.length } : {}),
        ...(fill ? { fill: { color: hex(fill) } } : {}),
      },
    }));
  });
  const { x, y, w } = areaOf(e);
  slide.addTable(rows, {
    x,
    y,
    w,
    colW: e.columnWidths.map(inches),
    rowH: e.rowHeights.map(inches),
    objectName: name,
  });
}

/** A native chart with its data sheet. Only the main level: PowerPoint has no way to open a detail in place. */
export function addChart(slide: PptxSlide, e: ChartElement, name: string, fonts: OfficeFonts): void {
  const isStacked = e.stack !== 'none';
  const isRound = e.type === 'pie' || e.type === 'donut';
  const isSingle = e.series.length === 1;
  const type = (
    { bar: 'bar', column: 'bar', line: 'line', area: 'area', pie: 'pie', donut: 'doughnut' } as const
  )[e.type];
  const common: ChartOptions = {
    ...areaOf(e),
    objectName: name,
    altText: e.title,
    chartColors: (e.type === 'line' && isSingle ? e.colors.slice(0, 1) : e.colors).map(hex),
    legendColor: hex(e.mutedColor),
    legendFontFace: fonts.office,
  };
  if (isRound) {
    // The legend carries the values, as on the screen, because a label over a pale slice would not be legible.
    const labels = e.labels.map((label, i) => `${label}: ${formatValue(e.series[0].values[i], e.format)}`);
    slide.addChart(type, [{ name: e.series[0].name, labels, values: e.series[0].values }], {
      ...common,
      holeSize: 60,
      showLegend: true,
      legendPos: 'r',
      legendFontSize: 14,
      showValue: false,
      showPercent: false,
      showLabel: false,
      dataBorder: { pt: 1.5, color: hex(e.backgroundColor) },
    });
    return;
  }
  const isPositive = e.series.every((s) => s.values.every((v) => v >= 0));
  slide.addChart(
    type,
    e.series.map((s) => ({ name: s.name, labels: e.labels, values: s.values })),
    {
      ...common,
      barDir: e.type === 'bar' ? 'bar' : 'col',
      barGapWidthPct: 55,
      ...(isStacked ? { barGrouping: 'stacked' as const } : {}),
      lineSize: 3,
      lineDataSymbolSize: 8,
      showLegend: !isSingle,
      legendPos: 't',
      legendFontSize: 12,
      showValue: e.type !== 'area',
      dataLabelColor: hex(e.textColor),
      dataLabelFontFace: fonts.office,
      dataLabelFontSize: isSingle ? 14 : 11,
      dataLabelFontBold: true,
      dataLabelFormatCode: excelFormat(e.format),
      // Stacked parts and areas only accept labels inside them.
      ...(isStacked
        ? { dataLabelPosition: 'ctr' as const }
        : { dataLabelPosition: e.type === 'line' ? ('t' as const) : ('outEnd' as const) }),
      catAxisLabelColor: hex(e.mutedColor),
      catAxisLabelFontFace: fonts.office,
      catAxisLabelFontSize: 12,
      catGridLine: { style: 'none' },
      // The types only accept "minMax", but the library writes what it receives.
      ...(e.type === 'bar' ? { catAxisOrientation: 'maxMin' as 'minMax' } : {}),
      valAxisHidden: true,
      valAxisLineShow: false,
      valGridLine: { style: 'none' },
      ...(isPositive ? { valAxisMinVal: 0 } : {}),
      // The values are already shares of 100.
      ...(e.stack === 'percent' ? { valAxisMaxVal: 100 } : {}),
    },
  );
}

export function addImage(
  pptx: Pptx,
  slide: PptxSlide,
  e: ImageElement,
  name: string,
  dataUri: string,
  natural: ImageSize,
): void {
  const isCircle = e.radius !== undefined && e.radius >= Math.min(e.w, e.h) / 2;
  const base = { data: dataUri.slice('data:'.length), altText: e.alt, objectName: name, rounding: isCircle };
  if (e.cover) {
    const scale = Math.max(e.w / natural.width, e.h / natural.height);
    const [w, h] = [natural.width * scale, natural.height * scale];
    const { x: focusX, y: focusY } = e.focus ?? { x: 0.5, y: 0.5 };
    const crop = {
      type: 'crop' as const,
      x: inches((w - e.w) * focusX),
      y: inches((h - e.h) * focusY),
      w: inches(e.w),
      h: inches(e.h),
    };
    slide.addImage({ ...base, ...areaOf(e), w: inches(w), h: inches(h), sizing: crop });
    return;
  }
  slide.addImage({ ...base, ...areaOf(e) });
  if (e.border)
    slide.addShape(pptx.ShapeType.rect, {
      ...areaOf(e),
      line: { color: hex(e.border), width: 0.75 },
      objectName: `${name} border`,
    });
}

export function setPageNumber(slide: PptxSlide, e: PageNumberElement, fonts: OfficeFonts): void {
  slide.slideNumber = {
    ...areaOf(e),
    align: 'right',
    valign: 'middle',
    margin: 0,
    fontFace: fonts.office,
    fontSize: points(13),
    color: hex(e.color),
  };
}
