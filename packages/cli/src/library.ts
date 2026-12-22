/**
 * Brands and templates kept in folders: brands/<id>/brand.json and templates/<id>/template.json, with the cards of a
 * template in templates/<id>/cards. They may also come from packs, which are packages with the same two folders.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  baseTemplate,
  createBrand,
  createTemplate,
  InputError,
  parseTemplate,
  type Brand,
  type DeckFiles,
  type MeasuredFonts,
  type Template,
} from '@proscenio/engine';

const SETTINGS = 'proscenio.json';
const FILES = { brands: 'brand.json', templates: 'template.json' } as const;
type Kind = keyof typeof FILES;

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new InputError(`${path}: ${(error as Error).message}`);
  }
}

/** Reads files of one folder and nothing outside it, because the paths come from data somebody else wrote. */
export function insideFolder(folder: string): (file: string) => Buffer {
  const root = resolve(folder);
  return (file) => {
    const path = resolve(root, file);
    const fromRoot = relative(root, path);
    if (fromRoot.startsWith('..') || isAbsolute(fromRoot))
      throw new InputError(`"${file}" is outside ${root}`);
    return readFileSync(path);
  };
}

/** Folders of the packs a project declares: { "packs": ["@acme/slides", "./shared"] }. */
function packsOf(folder: string): string[] {
  const path = join(folder, SETTINGS);
  if (!existsSync(path)) return [];
  const { packs = [] } = readJson(path) as { packs?: unknown };
  if (!Array.isArray(packs)) throw new InputError(`${path}: "packs" must be a list`);
  return packs.map((pack) => {
    if (typeof pack !== 'string')
      throw new InputError(`${path}: a pack is the name of a package or a folder`);
    if (pack.startsWith('.')) return resolve(folder, pack);
    try {
      return dirname(createRequire(path).resolve(`${pack}/package.json`));
    } catch {
      throw new InputError(`${path}: the pack "${pack}" is not installed. Run: npm install ${pack}`);
    }
  });
}

/**
 * Looks for a brand or a template in the closest folder, then in the packs of that folder, then further up, and last in
 * the packs given by whoever called.
 */
function findFolder(id: string, kind: Kind, from: string, packs: readonly string[]): string {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new InputError(`"${id}" is not a valid id`);
  const findIn = (roots: readonly string[]) =>
    roots.map((root) => join(root, kind, id)).find((candidate) => existsSync(join(candidate, FILES[kind])));
  for (let folder = resolve(from); ; folder = dirname(folder)) {
    const found = findIn([folder, ...packsOf(folder)]);
    if (found) return found;
    if (folder === dirname(folder)) break;
  }
  const given = packs.map((pack) => resolve(pack));
  const found = findIn(given);
  if (found) return found;
  const places = [`from ${resolve(from)} up`, ...given.map((pack) => `in ${pack}`)];
  throw new InputError(`${kind}/${id} was not found ${places.join(', or ')}`);
}

export function loadBrand(folder: string): Brand {
  const read = insideFolder(folder);
  const metrics = join(folder, 'metrics.json');
  const icons = join(folder, 'icons.json');
  return createBrand(
    readJson(join(folder, FILES.brands)),
    { text: (file) => read(file).toString('utf8'), base64: (file) => read(file).toString('base64') },
    existsSync(metrics) ? (readJson(metrics) as MeasuredFonts) : undefined,
    existsSync(icons) ? readJson(icons) : undefined,
  );
}

/** One file per card, so that a company edits its cards like the ones of the engine. */
function cardsIn(folder: string): unknown[] {
  if (!existsSync(folder)) return [];
  const files = readdirSync(folder).filter((name) => name.endsWith('.json'));
  return files.sort().map((name) => readJson(join(folder, name)));
}

export function loadTemplate(id: string | undefined, from: string, packs: readonly string[] = []): Template {
  if (id === undefined) return baseTemplate();
  const folder = findFolder(id, 'templates', from, packs);
  const data = parseTemplate(readJson(join(folder, FILES.templates)));
  const base = loadTemplate(data.extends, folder, packs);
  const brand =
    data.brand === undefined ? undefined : loadBrand(findFolder(data.brand, 'brands', folder, packs));
  const cards = [...data.cards, ...cardsIn(join(folder, 'cards'))];
  return createTemplate({ ...data, cards }, base, brand);
}

/** Pictures of a deck, relative to the folder of the deck. */
export const deckFiles = (folder: string): DeckFiles => ({ read: insideFolder(folder) });
