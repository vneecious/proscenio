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
