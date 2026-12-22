/** Puts elements on a scene, checking that text fits where it is drawn. */
import type { Problem } from '../errors.js';
import type { Paragraph, TextMeasurer } from '../text/measure.js';
import type { Insets, LineElement, SceneElement, TextElement } from './scene.js';

export type TextStyle = Partial<
  Omit<TextElement, 'kind' | 'x' | 'y' | 'w' | 'h' | 'paragraphs' | 'target'>
> & { h?: number };
export const NO_PAD: Insets = [0, 0, 0, 0];

export class Pen {
  readonly elements: SceneElement[] = [];
  readonly problems: Problem[] = [];
  private nextId = 0;

  constructor(
    private readonly slideId: string,
    private readonly measurer: TextMeasurer,
  ) {}

  /** Full address of something in this slide. */
  address(path: string): string {
    return path ? `${this.slideId}/${path}` : this.slideId;
  }

  report(path: string, message: string): void {
    this.problems.push({ target: this.address(path), message });
  }

  /** An id no other box in the slide has. */
  newId(): string {
    return `box-${this.nextId++}`;
  }

  add<T extends SceneElement>(element: T): T {
    this.elements.push(element);
    return element;
  }

  /** Text box. Without a height, it takes the height of its content. */
  text(
    path: string | undefined,
    x: number,
    y: number,
    w: number,
    paragraphs: Paragraph[],
    style: TextStyle = {},
  ): TextElement {
    const pad = style.pad ?? NO_PAD;
    const usable = w - pad[1] - pad[3];
    const needed = Math.ceil(this.measurer.height(paragraphs, usable) + pad[0] + pad[2]);
    const h = style.h ?? needed;
    this.reportOverflow(path ?? '', paragraphs, usable, needed - h);
    return this.add({
      ...style,
      kind: 'text',
      target: path === undefined ? undefined : this.address(path),
      x,
      y,
      w,
      h,
      paragraphs,
      pad,
    });
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    style: Pick<LineElement, 'color' | 'weight' | 'order' | 'step'>,
  ): void {
    this.add({ kind: 'line', x1, y1, x2, y2, ...style });
  }

  private reportOverflow(path: string, paragraphs: Paragraph[], usable: number, excess: number): void {
    if (excess > 2) {
      const { size } = paragraphs[paragraphs.length - 1];
      const characters = Math.ceil((excess / size) * (usable / (size * 0.52)));
      this.report(path, `does not fit its box by ${excess} px. Cut about ${characters} characters`);
    }
    for (const p of paragraphs) {
      const word = this.measurer.wordTooWide(p, usable);
      if (word) this.report(path, `has the word "${word}", which is wider than its box`);
    }
  }
}
