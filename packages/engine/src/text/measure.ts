/**
 * Text measurement without a browser.
 *
 * Every measurement takes the worst case between the screen, PowerPoint and the font PowerPoint falls back to, so that
 * a slide that fits in HTML also fits in the PDF and in PowerPoint, even where the brand font is not installed.
 */

/** Indentation reserved for a bullet, in pixels. */
export const BULLET_INDENT = 22;

/** Fraction of the available width we allow ourselves to use. Covers kerning and rounding differences. */
const SAFE_WIDTH = 0.965;
const DEFAULT_LINE_HEIGHT = 1.35;
const FALLBACK_ADVANCE = 600;

export type FontRole = 'body' | 'heading';
/** Advance width of each character, per 1000 units. */
export type AdvanceTable = Record<string, number>;
/** One table per font weight: 400, 500, 600, 700. */
export type FamilyMetrics = Record<number, AdvanceTable>;

export interface FontMetrics {
  screen: FamilyMetrics;
  heading?: FamilyMetrics;
  /** What a reader without the brand fonts sees in PowerPoint. */
  fallback: FamilyMetrics;
}

/** One paragraph of a text box, already styled. */
export interface Paragraph {
  text: string;
  size: number;
  color: string;
  weight?: number;
  lineHeight?: number;
  /** Space after the paragraph, ignored in the last one. */
  gap?: number;
  font?: FontRole;
  bullet?: boolean;
  mono?: boolean;
  center?: boolean;
}

export interface TextRun {
  text: string;
  bold: boolean;
}

/** Splits "**bold**" markup into runs. */
export function parseRuns(text: string): TextRun[] {
  return text
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) =>
      /^\*\*[^*]+\*\*$/.test(part) ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false },
    );
}

/** Removes "**bold**" markup. */
export const stripMarkup = (text: string): string => text.replace(/\*\*([^*]+)\*\*/g, '$1');

export const lineHeightOf = (p: Paragraph): number => p.size * (p.lineHeight ?? DEFAULT_LINE_HEIGHT);

type Medium = 'screen' | 'office' | 'fallback';
const MEDIA: readonly Medium[] = ['screen', 'office', 'fallback'];

export class TextMeasurer {
  constructor(private readonly metrics: FontMetrics) {}

  /** Widest rendering of a single line, in pixels. */
  width(text: string, size: number, weight = 400, font: FontRole = 'body'): number {
    return Math.max(...MEDIA.map((medium) => this.widthIn(medium, text, size, weight, font)));
  }

  /** Number of lines the text takes, in the worst medium. */
  lineCount(text: string, size: number, weight: number, maxWidth: number, font: FontRole = 'body'): number {
    const effective = text.includes('**') ? Math.max(weight, 600) : weight;
    const usable = maxWidth * SAFE_WIDTH;
    return Math.max(...MEDIA.map((medium) => this.wrap(medium, text, size, effective, usable, font)));
  }

  /** Height of a list of paragraphs, gaps included. */
  height(paragraphs: readonly Paragraph[], maxWidth: number): number {
    return paragraphs.reduce((total, p, i) => {
      const usable = maxWidth - (p.bullet ? BULLET_INDENT : 0);
      const lines = p.mono ? 1 : this.lineCount(p.text, p.size, p.weight ?? 400, usable, p.font);
      return total + lines * lineHeightOf(p) + (i < paragraphs.length - 1 ? (p.gap ?? 0) : 0);
    }, 0);
  }

  /** First word that is wider than the available width, if any. */
  wordTooWide(p: Paragraph, maxWidth: number): string | undefined {
    if (p.mono) return undefined;
    const usable = maxWidth - (p.bullet ? BULLET_INDENT : 0);
    return stripMarkup(p.text)
      .split(/\s+/)
      .find((word) => this.width(word, p.size, p.weight, p.font) > usable);
  }

  private widthIn(medium: Medium, text: string, size: number, weight: number, font: FontRole): number {
    const table = this.tableFor(medium, weight, font);
    let total = 0;
    for (const char of stripMarkup(text)) total += table[char] ?? FALLBACK_ADVANCE;
    return (total * size) / 1000;
  }

  private tableFor(medium: Medium, weight: number, font: FontRole): AdvanceTable {
    // PowerPoint only knows regular and bold.
    const officeWeight = weight >= 600 ? 700 : 400;
    if (medium === 'fallback') return this.metrics.fallback[officeWeight];
    const family = (font === 'heading' ? this.metrics.heading : undefined) ?? this.metrics.screen;
    return family[medium === 'office' ? officeWeight : weight] ?? family[400];
  }

  private wrap(
    medium: Medium,
    text: string,
    size: number,
    weight: number,
    maxWidth: number,
    font: FontRole,
  ): number {
    let lines = 0;
    for (const paragraph of stripMarkup(text).split('\n')) {
      let current = '';
      lines++;
      for (const word of paragraph.split(' ')) {
        const attempt = current ? `${current} ${word}` : word;
        if (current && this.widthIn(medium, attempt, size, weight, font) > maxWidth) {
          lines++;
          current = word;
        } else current = attempt;
      }
    }
    return lines;
  }
}

/** Characters measured for each brand font: Latin, Latin Extended-A and common punctuation. */
export const MEASURED_CHARACTERS: readonly string[] = [
  ...Array.from({ length: 0x17f - 0x20 }, (_, i) => String.fromCharCode(i + 0x20)).filter(
    (char) => !/[\x7f-\x9f]/.test(char),
  ),
  ...Array.from('–—‘’“”•…€™→←↑↓−'),
];
