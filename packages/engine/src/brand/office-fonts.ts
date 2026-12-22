/** Reads the TrueType files a brand embeds in PowerPoint, and refuses the ones PowerPoint would ignore. */
import { InputError } from '../errors.js';

/** Files, as declared in the brand. PowerPoint only knows a regular and a bold face. */
export interface OfficeFontFile {
  family: string;
  bold?: boolean;
  file: string;
}

export interface OfficeFont {
  family: string;
  bold: boolean;
  /** The whole TrueType file. */
  data: Uint8Array;
  /** What the container of the embedded font repeats from the file. */
  panose: Uint8Array;
  italic: boolean;
  weight: number;
  /** Embedding permissions, as the font declares them. */
  permissions: number;
  unicodeRanges: readonly number[];
  codePageRanges: readonly number[];
  checksumAdjustment: number;
  names: Record<'family' | 'style' | 'version' | 'full', string>;
}

const TRUE_TYPE = 0x00010000;
const WINDOWS = 3;
const NAME_IDS = { family: 1, style: 2, full: 4, version: 5 } as const;
const RESTRICTED = 0x0002;

const tag = (view: DataView, at: number) =>
  String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));

function tablesOf(view: DataView): Map<string, number> {
  const tables = new Map<string, number>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const record = 12 + i * 16;
    tables.set(tag(view, record), view.getUint32(record + 8));
  }
  return tables;
}

function nameIn(view: DataView, table: number, id: number): string {
  const texts = table + view.getUint16(table + 4);
  for (let i = 0; i < view.getUint16(table + 2); i++) {
    const record = table + 6 + i * 12;
    if (view.getUint16(record) !== WINDOWS || view.getUint16(record + 6) !== id) continue;
    const start = texts + view.getUint16(record + 10);
    const units = Array.from({ length: view.getUint16(record + 8) / 2 }, (_, j) =>
      view.getUint16(start + j * 2),
    );
    return String.fromCharCode(...units);
  }
  return '';
}

export function readOfficeFont({ family, bold = false, file }: OfficeFontFile, data: Uint8Array): OfficeFont {
  const refuse = (reason: string) => new InputError(`fonts.officeFiles: "${file}" ${reason}`);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.byteLength < 12 || view.getUint32(0) !== TRUE_TYPE)
    throw refuse('is not a TrueType file (.ttf), the only kind PowerPoint embeds');
  try {
    const tables = tablesOf(view);
    if (tables.has('fvar')) throw refuse('is a variable font. Use one file for regular and another for bold');
    const [os2, head, name] = ['OS/2', 'head', 'name'].map((id) => tables.get(id));
    if (os2 === undefined || head === undefined || name === undefined)
      throw refuse('has no OS/2, head or name table');
    const names = {
      family: nameIn(view, name, NAME_IDS.family),
      style: nameIn(view, name, NAME_IDS.style),
      full: nameIn(view, name, NAME_IDS.full),
      version: nameIn(view, name, NAME_IDS.version),
    };
    if (names.family !== family)
      throw refuse(`calls itself "${names.family}", and PowerPoint would not find it as "${family}"`);
    const style = view.getUint16(os2 + 62);
    if (((style & 0x20) !== 0) !== bold)
      throw refuse(`is ${bold ? 'not ' : ''}a bold face. Check "bold" in the brand`);
    const hasCodePages = view.getUint16(os2) >= 1;
    return {
      family,
      bold,
      data,
      panose: data.subarray(os2 + 32, os2 + 42),
      italic: (style & 1) !== 0,
      weight: view.getUint16(os2 + 4),
      permissions: view.getUint16(os2 + 8),
      unicodeRanges: [42, 46, 50, 54].map((at) => view.getUint32(os2 + at)),
      codePageRanges: hasCodePages ? [78, 82].map((at) => view.getUint32(os2 + at)) : [0, 0],
      checksumAdjustment: view.getUint32(head + 8),
      names,
    };
  } catch (error) {
    if (error instanceof RangeError) throw refuse('is damaged');
    throw error;
  }
}

/** The font says that nobody may embed it. PowerPoint obeys, so the reader would see another font. */
export const forbidsEmbedding = ({ permissions }: OfficeFont): boolean => (permissions & 0xf) === RESTRICTED;
