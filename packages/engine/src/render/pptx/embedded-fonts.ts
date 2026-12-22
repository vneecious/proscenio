/**
 * Puts the fonts of the brand inside the PowerPoint file, so that it looks right where they are not installed. Each face
 * goes in the Embedded OpenType container (https://www.w3.org/submissions/EOT), without compression.
 */
import type JSZip from 'jszip';
import type { Brand } from '../../brand/brand.js';
import type { OfficeFont } from '../../brand/office-fonts.js';
import { escape } from '../markup.js';

const EOT_VERSION = 0x00020001;
const EOT_MAGIC = 0x504c;
const DEFAULT_CHARSET = 1;
/** Everything before the names, which vary in length. */
const FIXED_HEADER = 80;
const FONT_RELATIONSHIP = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/font';

export function toEot(font: OfficeFont): Uint8Array {
  const { family, style, version, full } = font.names;
  // The last one is the address the font is limited to. Empty means none.
  const names = [family, style, version, full, ''];
  const header = FIXED_HEADER + names.reduce((size, name) => size + 4 + name.length * 2, 0);
  const eot = new Uint8Array(header + font.data.length);
  const view = new DataView(eot.buffer);
  let at = 0;
  const u32 = (value: number) => {
    view.setUint32(at, value, true);
    at += 4;
  };
  const u16 = (value: number) => {
    view.setUint16(at, value, true);
    at += 2;
  };
  u32(eot.length);
  u32(font.data.length);
  u32(EOT_VERSION);
  u32(0); // Neither compressed nor a subset
  eot.set(font.panose, at);
  at += font.panose.length;
  eot[at++] = DEFAULT_CHARSET;
  eot[at++] = Number(font.italic);
  u32(font.weight);
  u16(font.permissions);
  u16(EOT_MAGIC);
  for (const range of [...font.unicodeRanges, ...font.codePageRanges]) u32(range);
  u32(font.checksumAdjustment);
  for (let reserved = 0; reserved < 4; reserved++) u32(0);
  for (const name of names) {
    u16(0); // Padding
    u16(name.length * 2);
    for (let i = 0; i < name.length; i++) u16(name.charCodeAt(i));
  }
  eot.set(font.data, at);
  return eot;
}

export async function embedFonts(zip: JSZip, { fonts, officeFonts }: Brand): Promise<void> {
  const used = new Set([fonts.office, fonts.officeHeading, fonts.officeMono]);
  const embedded = officeFonts.filter(({ family }) => used.has(family));
  if (!embedded.length) return;
  const edit = async (path: string, change: (xml: string) => string) =>
    zip.file(path, change(await zip.file(path)!.async('string')));
  const idOf = (font: OfficeFont) => `rIdFont${embedded.indexOf(font) + 1}`;
  const fileOf = (font: OfficeFont) => `fonts/font${embedded.indexOf(font) + 1}.fntdata`;

  for (const font of embedded) zip.file(`ppt/${fileOf(font)}`, toEot(font));
  await edit('[Content_Types].xml', (xml) =>
    xml.replace(/<Types[^>]*>/, '$&<Default Extension="fntdata" ContentType="application/x-fontdata"/>'),
  );
  const relationships = embedded.map(
    (font) => `<Relationship Id="${idOf(font)}" Type="${FONT_RELATIONSHIP}" Target="${fileOf(font)}"/>`,
  );
  await edit('ppt/_rels/presentation.xml.rels', (xml) =>
    xml.replace('</Relationships>', `${relationships.join('')}</Relationships>`),
  );
  const families = [...new Set(embedded.map(({ family }) => family))].map((family) => {
    const faces = embedded
      .filter((font) => font.family === family)
      .sort((a, b) => Number(a.bold) - Number(b.bold))
      .map((font) => `<p:${font.bold ? 'bold' : 'regular'} r:id="${idOf(font)}"/>`);
    return `<p:embeddedFont><p:font typeface="${escape(family)}"/>${faces.join('')}</p:embeddedFont>`;
  });
  await edit('ppt/presentation.xml', (xml) =>
    xml
      // Whoever edits and saves the file keeps the whole fonts, and not only the letters in use.
      .replace(/ (saveSubsetFonts|embedTrueTypeFonts)="[^"]*"/g, '')
      .replace('<p:presentation ', '<p:presentation embedTrueTypeFonts="1" ')
      .replace(/<p:notesSz[^>]*\/>/, `$&<p:embeddedFontLst>${families.join('')}</p:embeddedFontLst>`),
  );
}
