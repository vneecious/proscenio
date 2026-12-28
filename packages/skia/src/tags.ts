/**
 * Says what each part of a PDF is, for people who use a screen reader: titles, texts, tables, and what a picture shows.
 *
 * Skia draws the PDF, but its canvas has no way to say this. So the drawing leaves a tiny mark before each part, and here
 * each mark becomes a tag, which is not drawn.
 */
import type { SKRSContext2D } from '@napi-rs/canvas';
import { PDFArray, PDFDocument, PDFHexString, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import type { PDFContext, PDFDict, PDFPage, PDFRef } from 'pdf-lib';

export type Tag =
  | { type: 'H2' | 'P'; text: string }
  | { type: 'Figure'; alt: string }
  /** `table` is the same object in every cell of a table. */
  | { type: 'TH' | 'TD'; text: string; table: object; row: number }
  /** Only for the eyes, such as a line or a background. */
  | { type: 'Artifact' };

/** Nothing else is this small, and it is covered or removed. */
const MARK = [7, 7, 0.25, 0.25] as const;
const DRAWN_MARK = /^7 7 \.25 \.25 re\r?\nf$/gm;

/** What comes next, until another mark, is `tag`. */
export function mark(ctx: SKRSContext2D, tags: Tag[], tag: Tag): void {
  tags.push(tag);
  // Whatever the page is doing, the mark is a plain rectangle.
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000000';
  ctx.fillRect(...MARK);
  ctx.restore();
}

/** `tags` has the ones of each page, in the order of the marks. */
export async function addTags(
  file: Uint8Array,
  tags: readonly (readonly Tag[])[],
  language: string,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(file, { updateMetadata: false });
  const { context, catalog } = pdf;
  const [root, body] = [context.nextRef(), context.nextRef()];
  const sections = pdf.getPages().map((page, i) => tagPage(context, page, i, tags[i], body));
  context.assign(
    body,
    context.obj({ Type: 'StructElem', S: 'Document', P: root, K: sections.map(({ ref }) => ref) }),
  );
  const owners = sections.flatMap(({ owners }, i) => [i, owners]);
  context.assign(root, context.obj({ Type: 'StructTreeRoot', K: [body], ParentTree: { Nums: owners } }));
  catalog.set(PDFName.of('StructTreeRoot'), root);
  catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
  catalog.set(PDFName.of('Lang'), PDFHexString.fromText(language));
  catalog.set(PDFName.of('ViewerPreferences'), context.obj({ DisplayDocTitle: true }));
  return pdf.save({ useObjectStreams: false });
}

function tagPage(context: PDFContext, page: PDFPage, index: number, tags: readonly Tag[], body: PDFRef) {
  const section = context.nextRef();
  /** The element of each piece of the page, by the number of the piece. */
  const owners: PDFRef[] = [];
  const parts: PDFRef[] = [];
  let table: { of: object; ref: PDFRef; rows: PDFRef[] } | undefined;
  let row: { at: number; ref: PDFRef; cells: PDFRef[] } | undefined;

  const add = (
    type: string,
    parent: PDFRef,
    children: PDFRef[] | number,
    more: { Alt?: PDFHexString; ActualText?: PDFHexString },
  ) =>
    context.register(
      context.obj({ Type: 'StructElem', S: type, P: parent, Pg: page.ref, K: children, ...more }),
    );
  const operators = tags.map((tag) => {
    if (tag.type === 'Artifact') return '/Artifact BMC';
    const id = owners.length;
    if ('table' in tag) {
      if (table?.of !== tag.table) {
        const ref = context.nextRef();
        table = { of: tag.table, ref, rows: [] };
        row = undefined;
        parts.push(ref);
      }
      if (row?.at !== tag.row) {
        row = { at: tag.row, ref: context.nextRef(), cells: [] };
        table.rows.push(row.ref);
      }
      row.cells.push(add(tag.type, row.ref, id, { ActualText: PDFHexString.fromText(tag.text) }));
      owners.push(row.cells.at(-1)!);
      // Written again with each cell, because only the last one knows all of them.
      const common = { Type: 'StructElem', Pg: page.ref };
      context.assign(row.ref, context.obj({ ...common, S: 'TR', P: table.ref, K: row.cells }));
      context.assign(table.ref, context.obj({ ...common, S: 'Table', P: section, K: table.rows }));
    } else {
      const content =
        'alt' in tag
          ? { Alt: PDFHexString.fromText(tag.alt) }
          : { ActualText: PDFHexString.fromText(tag.text) };
      const ref = add(tag.type, section, id, content);
      parts.push(ref);
      owners.push(ref);
    }
    return `/${tag.type} <</MCID ${id}>> BDC`;
  });
  context.assign(section, context.obj({ Type: 'StructElem', S: 'Sect', P: body, K: parts }));

  page.node.set(PDFName.of('Contents'), context.register(replaceMarks(context, page.node, operators)));
  page.node.set(PDFName.of('StructParents'), context.obj(index));
  page.node.set(PDFName.of('Tabs'), PDFName.of('S'));
  return { ref: section, owners };
}

function replaceMarks(context: PDFContext, page: PDFDict, operators: readonly string[]) {
  const contents = page.lookup(PDFName.of('Contents'));
  const streams =
    contents instanceof PDFArray ? contents.asArray().map((ref) => context.lookup(ref)) : [contents];
  const drawing = streams
    .map((stream) => {
      if (!(stream instanceof PDFRawStream)) throw new Error('A page of the PDF has no drawing');
      return Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
    })
    .join('\n');
  let count = 0;
  const tagged = drawing.replace(DRAWN_MARK, () => `${count ? 'EMC\n' : ''}${operators[count++]}`);
  // A tag in the wrong place would tell a person something false.
  if (count !== operators.length) throw new Error(`The page has ${count} marks and ${operators.length} tags`);
  return context.flateStream(Buffer.from(count ? `${tagged}\nEMC\n` : tagged, 'latin1'));
}
