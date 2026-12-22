import {
  build,
  check,
  type Deck,
  type DeckFiles,
  type Platform,
  type Scene,
  type SceneElement,
  type Template,
} from '@proscenio/engine';
import JSZip from 'jszip';

/** One white pixel. Enough wherever the content of a picture does not matter. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
);

export const files: DeckFiles = { read: () => PIXEL };
/** Stands in for the browser, so that unit tests run without one. */
export const fakePlatform: Platform = {
  screenshot: () => Promise.resolve(PIXEL),
  printPdf: () => Promise.resolve(new Uint8Array()),
  evaluate: () => Promise.resolve([]),
};

export const deckOf = (...slides: Record<string, unknown>[]): Deck => ({
  title: 'Test',
  slides: slides.map((slide, i) => ({ id: `slide-${i + 1}`, card: 'process', ...slide })),
});

/** The scene of a deck with a single slide, which must be valid. */
export function sceneOf(slide: Record<string, unknown>): Scene {
  const { errors, scenes } = check(deckOf(slide), { files });
  if (errors.length) throw new Error(JSON.stringify(errors));
  return scenes[0];
}

type OfKind<K extends SceneElement['kind']> = Extract<SceneElement, { kind: K }>;
export const elementsOf = <K extends SceneElement['kind']>(scene: Scene, kind: K): OfKind<K>[] =>
  scene.elements.filter((e): e is OfKind<K> => e.kind === kind);

/** Builds a PowerPoint file and returns its parts as text, by path. */
export async function openPptx(
  deck: Deck,
  template?: Template,
): Promise<(path: string | RegExp) => Promise<string>> {
  const { errors, outputs } = await build(deck, fakePlatform, { template, files, formats: ['pptx'] });
  if (!outputs.pptx) throw new Error(JSON.stringify(errors));
  const zip = await JSZip.loadAsync(outputs.pptx);
  return async (path) => {
    const file = typeof path === 'string' ? zip.file(path) : zip.file(path).at(0);
    if (!file) throw new Error(`${String(path)} is not in the file`);
    return file.async('string');
  };
}

export const decode = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);
