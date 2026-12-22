/**
 * PptxGenJS with the types it really has. Its package describes itself as CommonJS, so TypeScript sees the class under
 * `default`, while Node.js and bundlers deliver the class itself.
 */
import library from 'pptxgenjs';
import type Library from 'pptxgenjs';

export type Pptx = Library.default;
export type PptxSlide = Library.default.Slide;
export type TextRun = Library.default.TextProps;
export type Border = Library.default.BorderProps;
export type ShapeOptions = Library.default.ShapeProps;
export type ShapePoint = NonNullable<ShapeOptions['points']>[number];
export type TableRow = Library.default.TableRow;
export type ChartOptions = Library.default.IChartOpts;
export type MasterObject = NonNullable<Library.default.SlideMasterProps['objects']>[number];

export const createPptx = (): Pptx => new (library as unknown as new () => Pptx)();
