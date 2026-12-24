/**
 * Characters that nobody sees and XML forbids. They come with text copied from a PDF or from PowerPoint, and a single one
 * makes PowerPoint discard the whole slide. A browser ignores them, so nothing visible is lost.
 */
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u0008\u000e-\u001f\ufffe\uffff]/g;
/** The line break inside a paragraph, as PowerPoint copies it, and the page break. */
// eslint-disable-next-line no-control-regex
const BREAKS = /[\u000b\u000c]/g;

/** Takes them out of every text inside a value. */
export function dropControls<T>(value: T): T;
export function dropControls(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(BREAKS, ' ').replace(CONTROLS, '');
  if (Array.isArray(value)) return value.map((item: unknown) => dropControls(item));
  if (typeof value !== 'object' || value === null) return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, dropControls(item)]));
}
