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
import { loadTemplate, withChrome } from '@proscenio/cli';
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

/** Papers of the brand: the shadow and the light of a fold. */
const VIOLET = ['#2a14b8', '#6a50ff'];
const LILAC = ['#a596f5', '#f1eeff'];
const PEACH = ['#f07f55', '#ffd2ba'];
const ROOMS = [
  ['#3517e6', VIOLET, LILAC, PEACH],
  ['#ffd9c7', PEACH, LILAC, VIOLET],
  ['#cfc6ff', LILAC, PEACH, VIOLET],
];

/** A round paper lamp, folded like a fan. The light comes from above, on the left. */
function rosette(x, y, radius, folds, [shadow, light]) {
  const at = (angle, r) => `${(x + r * Math.cos(angle)).toFixed(1)},${(y + r * Math.sin(angle)).toFixed(1)}`;
  const halves = Array.from({ length: folds * 2 }, (_, i) => {
    const [start, end] = [i, i + 1].map((edge) => (edge * Math.PI) / folds);
    const [from, to] = i % 2 ? [radius * 0.96, radius] : [radius, radius * 0.96];
    const lit = 0.5 + 0.5 * Math.cos(start + 2.3 + (i % 2 ? -0.9 : 0.9));
    return `<polygon points="${x},${y} ${at(start, from)} ${at(end, to)}" fill="${light}" fill-opacity="${lit.toFixed(2)}"/>`;
  });
  return (
    `<circle cx="${x + radius * 0.05}" cy="${y + radius * 0.1}" r="${radius}" fill="#110838" opacity=".22"/>` +
    `<circle cx="${x}" cy="${y}" r="${radius * 0.97}" fill="${shadow}"/>${halves.join('')}`
  );
}

/** Folded lamps on a wall. */
function lamps(index) {
  const [wall, big, middle, small] = ROOMS[index % ROOMS.length];
  return (
    `<rect width="1600" height="900" fill="${wall}"/>` +
    rosette(800, 450, 350, 30, big) +
    rosette(800, 450, 200, 24, middle) +
    rosette(800, 450, 84, 16, small) +
    rosette(270, 690, 150, 22, middle) +
    rosette(1370, 200, 130, 20, small)
  );
}

/** A page of a store, wide or tall. */
const store = (width, height) =>
  `<rect width="${width}" height="${height}" fill="#fff"/><rect width="${width}" height="${height * 0.5}" fill="#3517e6"/>` +
  rosette(width / 2, height * 0.25, Math.min(width, height) * 0.19, 24, PEACH) +
  [0, 1, 2]
    .map(
      (i) =>
        `<rect x="${width * (0.06 + i * 0.305)}" y="${height * 0.58}" width="${width * 0.27}" height="${height * 0.3}" rx="16" fill="#e6e1ff"/>`,
    )
    .join('');

const MARKS = [
  '<circle cx="150" cy="150" r="80"/>',
  '<rect x="75" y="75" width="150" height="150" rx="30"/>',
  '<path d="M150 65L240 225H60Z"/>',
  '<path d="M150 60L240 150L150 240L60 150Z"/>',
];
const partner = (index) =>
  `<g fill="#150a4d">${MARKS[index % MARKS.length]}<rect x="280" y="110" width="${240 + index * 20}" height="34" rx="17"/><rect x="280" y="166" width="170" height="24" rx="12" opacity=".5"/></g>`;

/** What stands in for the pictures of the examples, by the name this script gives them. */
function drawPicture(chrome, name) {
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
          : [1600, 900, lamps(index)];
  const html = `<!DOCTYPE html><style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${content}</svg>`;
  return chrome.screenshot(html, { width, height, transparent: card === 'logos' });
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
const { outputs, errors } = await withChrome(async (chrome) => {
  const pictures = new Map();
  for (const name of names) pictures.set(name, await drawPicture(chrome, name));
  return build({ title: 'Slides', slides }, chrome, {
    template,
    files: { read: (name) => pictures.get(name) },
    formats: ['pdf'],
  });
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
