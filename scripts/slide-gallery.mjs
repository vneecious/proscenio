/**
 * Draws every kind of slide with the example brand and lists them in the README. Run it after the build, when a slide
 * card is new or looks different. Needs pdftoppm: npm run gallery
 */
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromePlatform, loadTemplate } from '@proscenio/cli';
import { build } from '@proscenio/engine';

const FOLDER = 'docs/slides';
const COLUMNS = 3;
/** Points of the page are 960 wide, so this makes pictures of 640 pixels. */
const RESOLUTION = '48';
const GROUPS = {
  'Open, divide and close': ['cover', 'contents', 'section', 'statement', 'closing'],
  'Ideas and text': ['key-ideas', 'icon-points', 'text-columns', 'before-after', 'testimonial'],
  'Numbers and data': [
    'key-numbers',
    'data-chart',
    'dashboard',
    'data-table',
    'goals',
    'conversion',
    'evaluation',
    'pricing',
  ],
  'Processes and structures': ['process', 'loop', 'hierarchy', 'relationships', 'layered', 'quadrants'],
  'Time and projects': ['roadmap', 'milestones', 'month-plan'],
  'Pictures, products and people': [
    'photo',
    'full-picture',
    'gallery',
    'illustrated-ideas',
    'screenshot',
    'device-mockup',
    'logos',
    'team',
  ],
  'Everything else': ['code-sample', 'composition'],
};

const NIGHTS = [
  ['#1d2a4d', '#ffd23f'],
  ['#3b1f3f', '#ff8a5c'],
  ['#123c3a', '#ffe9b0'],
];

/** A paper lamp at night. */
function lamp(index) {
  const [night, light] = NIGHTS[index % NIGHTS.length];
  const lamps = [
    [800, 420, 190],
    [330, 300, 90],
    [1270, 250, 110],
  ].map(
    ([x, y, r]) =>
      `<path d="M${x} 0V${y - r}" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>` +
      `<circle cx="${x}" cy="${y}" r="${r * 1.7}" fill="${light}" opacity=".12"/>` +
      `<circle cx="${x}" cy="${y}" r="${r * 1.3}" fill="${light}" opacity=".2"/>` +
      `<circle cx="${x}" cy="${y}" r="${r}" fill="${light}"/>` +
      [0.35, 0.7]
        .map(
          (part) =>
            `<ellipse cx="${x}" cy="${y}" rx="${r * part}" ry="${r}" fill="none" stroke="${night}" stroke-opacity=".25" stroke-width="4"/>`,
        )
        .join(''),
  );
  return `<rect width="1600" height="900" fill="${night}"/>${lamps.join('')}<path d="M0 780H1600V900H0Z" fill="#000" opacity=".25"/>`;
}

/** A page of a store, wide or tall. */
const store = (width, height) =>
  `<rect width="${width}" height="${height}" fill="#fffdf5"/><rect width="${width}" height="${height * 0.5}" fill="#ffd23f"/>` +
  `<circle cx="${width / 2}" cy="${height * 0.26}" r="${Math.min(width, height) * 0.17}" fill="#ff5a36"/>` +
  [0, 1, 2]
    .map(
      (i) =>
        `<rect x="${width * (0.06 + i * 0.305)}" y="${height * 0.58}" width="${width * 0.27}" height="${height * 0.3}" rx="16" fill="#ffe3d6"/>`,
    )
    .join('');

const MARKS = [
  '<circle cx="150" cy="150" r="80"/>',
  '<rect x="75" y="75" width="150" height="150" rx="30"/>',
  '<path d="M150 65L240 225H60Z"/>',
  '<path d="M150 60L240 150L150 240L60 150Z"/>',
];
const partner = (index) =>
  `<g fill="#2b1a12">${MARKS[index % MARKS.length]}<rect x="280" y="110" width="${240 + index * 20}" height="34" rx="17"/><rect x="280" y="166" width="170" height="24" rx="12" opacity=".5"/></g>`;

/** What stands in for the pictures of the examples, by the name this script gives them. */
function drawPicture(name) {
  const [card, position] = name.split('/');
  const index = parseInt(position);
  const [width, height, content] =
    card === 'logos'
      ? [600, 300, partner(index)]
      : card === 'device-mockup'
        ? index
          ? [600, 1200, store(600, 1200)]
          : [1600, 1000, store(1600, 1000)]
        : card === 'screenshot'
          ? [1600, 1000, store(1600, 1000)]
          : [1600, 900, lamp(index)];
  const html = `<!DOCTYPE html><style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${content}</svg>`;
  return chromePlatform.screenshot(html, { width, height, transparent: card === 'logos' });
}

const template = loadTemplate('pirilume', 'examples');
const cards = new Map(template.registry.slides().map((card) => [card.id, card]));
const listed = Object.values(GROUPS).flat();
const wrong = [...cards.keys(), ...listed].filter((id) => !cards.has(id) || !listed.includes(id));
if (wrong.length) throw new Error(`put each slide in one group of this script: ${wrong.join(', ')}`);

const names = [];
const slides = listed.map((id) => {
  let count = 0;
  const example = JSON.stringify(cards.get(id).example).replaceAll('"example.png"', () => {
    names.push(`${id}/${count++}.png`);
    return JSON.stringify(names.at(-1));
  });
  return { ...JSON.parse(example), id, card: id };
});
const pictures = new Map(await Promise.all(names.map(async (name) => [name, await drawPicture(name)])));

const { outputs, errors } = await build({ title: 'Slides', slides }, chromePlatform, {
  template,
  files: { read: (name) => pictures.get(name) },
  formats: ['pdf'],
});
if (errors.length) throw new Error(errors.map(({ target, message }) => `${target}: ${message}`).join('\n'));
const work = mkdtempSync(join(tmpdir(), 'proscenio-gallery-'));
rmSync(FOLDER, { recursive: true, force: true });
mkdirSync(FOLDER, { recursive: true });
writeFileSync(join(work, 'slides.pdf'), outputs.pdf);
execFileSync('pdftoppm', ['-r', RESOLUTION, '-png', join(work, 'slides.pdf'), join(FOLDER, 'page')]);
const pages = readdirSync(FOLDER).sort();
if (pages.length !== listed.length) throw new Error(`${pages.length} pages for ${listed.length} slides`);
pages.forEach((page, i) => renameSync(join(FOLDER, page), join(FOLDER, `${listed[i]}.png`)));
rmSync(work, { recursive: true });

const cell = (id) => {
  const { name, purpose } = cards.get(id);
  const picture = `<img src="${FOLDER}/${id}.png" alt="Example of the slide ${name}" width="270">`;
  return `<td width="33%" valign="top">${picture}<br><b>${name}</b> <code>${id}</code><br>${purpose}</td>`;
};
const table = (ids) => {
  const rows = Array.from({ length: Math.ceil(ids.length / COLUMNS) }, (_, i) =>
    ids.slice(i * COLUMNS, (i + 1) * COLUMNS),
  );
  return `<table>\n${rows.map((row) => `<tr>\n${row.map(cell).join('\n')}\n</tr>`).join('\n')}\n</table>`;
};
const gallery = Object.entries(GROUPS).map(([title, ids]) => `### ${title}\n\n${table(ids)}`);
const readme = readFileSync('README.md', 'utf8');
const [before, rest] = readme.split('<!-- slides:start -->');
const after = rest?.split('<!-- slides:end -->')[1];
if (after === undefined) throw new Error('README.md lost the marks around the list of slides');
const intro = `There are ${listed.length} kinds of slide. The pictures use the example brand, and another brand changes the colors, fonts and logo.`;
writeFileSync(
  'README.md',
  `${before}<!-- slides:start -->\n\n${intro}\n\n${gallery.join('\n\n')}\n\n<!-- slides:end -->${after}`,
);
process.stdout.write(`${listed.length} slides in ${FOLDER} and README.md\n`);
