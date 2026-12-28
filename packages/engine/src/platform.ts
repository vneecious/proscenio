import type { Brand, LogoVersion, Theme } from './brand/brand.js';
import type { DeckFiles } from './deck/check.js';
import type { Deck } from './deck/deck.js';
import type { EmbedElement, PageBackground, Scene } from './layout/scene.js';

/**
 * What the engine asks from the machine it runs on. The engine itself never opens a file or a browser, so it runs in
 * Node.js, in a web page or in a server without changes.
 */
export interface Platform {
  /** Takes a picture of a page, as PNG, at a resolution good enough for a projector. */
  screenshot(
    html: string,
    size: { width: number; height: number; transparent?: boolean },
  ): Promise<Uint8Array>;
  /** Prints a page with one slide per sheet. */
  printPdf(html: string): Promise<Uint8Array>;
  /** Opens a page and returns the JSON it writes in `<body data-result>`. */
  evaluate(html: string): Promise<unknown>;
}

/** What there is to draw, already laid out. */
export interface Drawing {
  deck: Deck;
  scenes: readonly Scene[];
  /** In the palette of the deck. */
  brand: Brand;
  files: DeckFiles;
}

/**
 * Who draws what the engine cannot write by itself: the PDF, and the pictures that PowerPoint needs. A browser is one
 * artist, which reads the HTML. Another one can draw the scenes directly, without a browser.
 */
export interface Artist {
  /** Embeds that it can draw. */
  readonly embedFormats: readonly EmbedElement['format'][];
  /** Addresses of the texts that go out of their boxes with the real fonts. */
  findOverflow(drawing: Drawing): Promise<string[]>;
  drawPdf(drawing: Drawing): Promise<Uint8Array>;
  /** A PNG or JPG of a whole page with only its background. */
  drawBackground(background: PageBackground, theme: Theme, brand: Brand): Promise<Uint8Array>;
  /** A PNG with a transparent background, `width` pixels wide. */
  drawLogo(version: LogoVersion, brand: Brand, width: number): Promise<Uint8Array>;
  /** A PNG with a transparent background. */
  drawEmbed(embed: EmbedElement, theme: Theme, brand: Brand): Promise<Uint8Array>;
}
