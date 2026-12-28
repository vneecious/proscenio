#!/usr/bin/env node
/** The `proscenio` command. Each command is a thin wrapper over the engine: it reads files, calls it and writes files. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  applyEdit,
  build,
  check,
  createBrand,
  deckJsonSchema,
  deckSchema,
  describeCards,
  InputError,
  OUTPUT_FORMATS,
  parseBrand,
  proveCard,
  templateFromDeck,
  type Deck,
  type OutputFormat,
  type Problem,
} from '@proscenio/engine';
import { withChrome } from './chrome.js';
import { measureFonts } from './fonts.js';
import { readIcons } from './icons.js';
import { History } from './history.js';
import { deckFiles, insideFolder, loadTemplate, readJson } from './library.js';

const USAGE = `proscenio cards [--template id]                     cards available, when to use each one and what can change
proscenio schema [--template id]                    JSON Schema of a deck, for an API or an MCP server
proscenio prove [card] [--template id] [--out dir]  tests cards with little, typical and a lot of content
proscenio brand data.json --out brands/id           creates a brand, measures its fonts and reads its icons
proscenio check deck.json                           says what is wrong, without building
proscenio build deck.json [--out dir] [--formats html,presenter,review,pdf,pptx]
proscenio edit deck.json edit.json                  changes only what was pointed at, and keeps the previous version
proscenio undo deck.json                            goes back to the previous version
proscenio template deck.json --id id [--name name]  turns a deck into a template
proscenio new template-id --out deck.json           starts a deck from the pages of a template

--pack folder  also looks for templates and brands there. For a deck that is outside the folder of its template`;

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    template: { type: 'string' },
    out: { type: 'string' },
    formats: { type: 'string' },
    id: { type: 'string' },
    name: { type: 'string' },
    pack: { type: 'string', multiple: true },
    help: { type: 'boolean', short: 'h' },
  },
});
const [command = '', first, second] = positionals;

const findTemplate = (id: string | undefined, from: string) => loadTemplate(id, from, options.pack);
const print = (text: string) => void process.stdout.write(`${text}\n`);
const writeJson = (path: string, data: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
};
function required(value: string | undefined, what: string): string {
  if (value === undefined) throw new InputError(`missing ${what}\n\n${USAGE}`);
  return value;
}
/** Prints problems and returns true when none of them stops the work. */
function report(errors: readonly Problem[], warnings: readonly Problem[] = []): boolean {
  for (const { target, message } of errors) print(`error    ${target}: ${message}`);
  for (const { target, message } of warnings) print(`warning  ${target}: ${message}`);
  if (errors.length) process.exitCode = 1;
  return errors.length === 0;
}

function openDeck(path: string) {
  const deck = readJson(path) as Deck;
  const folder = dirname(path);
  return {
    deck,
    options: { template: findTemplate(options.template ?? deck.template, folder), files: deckFiles(folder) },
  };
}

function parseFormats(text: string | undefined): readonly OutputFormat[] | undefined {
  if (text === undefined) return undefined;
  return text.split(',').map((name) => {
    const format = OUTPUT_FORMATS.find((known) => known === name);
    if (!format) throw new InputError(`"${name}" is not a format. Use: ${OUTPUT_FORMATS.join(', ')}`);
    return format;
  });
}
const outputName = (format: OutputFormat, name: string) =>
  format === 'review' || format === 'presenter' ? `${name}-${format}.html` : `${name}.${format}`;

const commands: Record<string, () => void | Promise<void>> = {
  cards() {
    const { registry, brand } = findTemplate(options.template, '.');
    print(describeCards(registry, brand));
  },
  schema() {
    const { registry, brand } = findTemplate(options.template, '.');
    print(JSON.stringify(deckJsonSchema(registry, brand), null, 2));
  },
  prove() {
    const template = findTemplate(options.template, '.');
    const { registry } = template;
    const all = [...registry.components(), ...registry.slides()];
    const chosen = first === undefined ? all : all.filter((card) => card.id === first);
    if (!chosen.length) throw new InputError(`there is no component or slide "${first}"`);
    for (const proof of chosen.flatMap((card) => proveCard(card, template))) {
      const status = !proof.problems.length ? 'ok      ' : proof.required ? 'error   ' : 'limit   ';
      print(
        `${status} ${proof.card}, ${proof.case}${proof.problems.map((p) => `\n           ${p.target}: ${p.message}`).join('')}`,
      );
      if (proof.problems.length && proof.required) process.exitCode = 1;
      if (options.out)
        writeJson(join(options.out, `${proof.card}-${proof.case}.json`), {
          title: proof.card,
          slides: [proof.slide],
        });
    }
  },
  async brand() {
    const data = parseBrand(readJson(required(first, 'the file with the brand data')));
    const folder = required(options.out, '--out with the folder of the brand');
    const read = insideFolder(folder);
    const metrics = await withChrome((chrome) => measureFonts(data, folder, chrome));
    const assets = {
      text: (file: string) => read(file).toString('utf8'),
      base64: (file: string) => read(file).toString('base64'),
    };
    const icons = readIcons(join(folder, 'icons'));
    const { name, warnings } = createBrand(data, assets, metrics, icons);
    writeJson(join(folder, 'brand.json'), data);
    writeFileSync(join(folder, 'metrics.json'), JSON.stringify(metrics));
    if (icons) writeFileSync(join(folder, 'icons.json'), JSON.stringify(icons));
    for (const warning of warnings) print(`warning  ${warning}`);
    print(`Brand "${name}" created in ${folder}`);
  },
  check() {
    const { deck, options: context } = openDeck(required(first, 'the deck'));
    const { errors, warnings } = check(deck, context);
    if (report(errors, warnings)) print('The deck is ready to build');
  },
  async build() {
    const path = required(first, 'the deck');
    const { deck, options: context } = openDeck(path);
    const folder = options.out ?? join(dirname(path), 'out');
    const { errors, warnings, outputs } = await withChrome((chrome) =>
      build(deck, chrome, { ...context, formats: parseFormats(options.formats) }),
    );
    if (!report(errors, warnings)) return;
    mkdirSync(folder, { recursive: true });
    for (const format of OUTPUT_FORMATS) {
      const bytes = outputs[format];
      if (!bytes) continue;
      const file = join(folder, outputName(format, basename(path, '.json')));
      writeFileSync(file, bytes);
      print(file);
    }
  },
  edit() {
    const path = required(first, 'the deck');
    const { deck, options: context } = openDeck(path);
    const changed = applyEdit(deck, readJson(required(second, 'the file with the edit')));
    const { errors, warnings } = check(changed, context);
    if (!report(errors, warnings)) return void print('Nothing was changed');
    new History(path).save();
    writeJson(path, changed);
    print('Changed');
  },
  undo() {
    const undone = new History(required(first, 'the deck')).undo();
    print(undone ? 'Back to the previous version' : 'There is no previous version');
  },
  template() {
    const path = required(first, 'the deck');
    const data = templateFromDeck(deckSchema.parse(readJson(path)), {
      id: required(options.id, '--id'),
      name: options.name,
    });
    const file = join(options.out ?? join('templates', data.id), 'template.json');
    if (existsSync(file)) throw new InputError(`${file} already exists`);
    writeJson(file, data);
    print(file);
  },
  new() {
    const id = required(first, 'the template');
    const file = required(options.out, '--out with the new deck');
    if (existsSync(file)) throw new InputError(`${file} already exists`);
    const { pages, name } = findTemplate(id, dirname(file));
    if (!pages) throw new InputError(`the template "${id}" has no starting pages`);
    writeJson(file, { title: name, template: id, slides: pages });
    print(file);
  },
};

try {
  if (Object.hasOwn(commands, command)) await commands[command]();
  else print(USAGE);
} catch (error) {
  if (!(error instanceof Error)) throw error;
  process.stderr.write(`error    ${error.message}\n`);
  process.exitCode = 1;
}
