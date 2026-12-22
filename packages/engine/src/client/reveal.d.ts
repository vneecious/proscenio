/** The part of reveal.js the client uses. It is loaded as a global by the script that comes before. */
interface RevealApi {
  initialize(options: Record<string, unknown>): Promise<void>;
  slide(index: number): void;
  getCurrentSlide(): HTMLElement;
  on(event: 'slidechanged', listener: (event: { currentSlide: HTMLElement }) => void): void;
}
declare const Reveal: RevealApi;
interface Window {
  RevealNotes?: unknown;
}
