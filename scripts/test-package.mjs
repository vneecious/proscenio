/**
 * Installs the engine the way another project does, from packed files and in an empty folder, together with a pack of a
 * made-up company, and builds a deck with it. It catches what tests inside the repository cannot: files left out of a
 * package and undeclared dependencies. It does the same with the bundle, which has nothing to install. Run it after the
 * build.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'proscenio-package-'));
const run = (command, args, cwd = folder) => execFileSync(command, args, { cwd, encoding: 'utf8' });
const write = (path, data) => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), JSON.stringify(data));
};

try {
  for (const name of ['engine', 'cli', 'skia'])
    run('npm', ['pack', '--silent', '-w', `@proscenio/${name}`, '--pack-destination', folder], process.cwd());
  const archives = readdirSync(folder).filter((name) => name.endsWith('.tgz'));

  write('pack/package.json', { name: '@acme/slides', version: '1.0.0' });
  write('pack/brands/acme/brand.json', { name: 'Acme', colors: { accent: '#0a7d5a' } });
  write('pack/templates/acme/template.json', { id: 'acme', name: 'Acme', brand: 'acme' });
  write('package.json', { name: 'somebody-elses-project', private: true });
  write('proscenio.json', { packs: ['@acme/slides'] });
  write('deck.json', {
    title: 'First deck',
    template: 'acme',
    slides: [
      { id: 'cover', card: 'cover', title: 'First deck' },
      {
        id: 'steps',
        card: 'process',
        title: 'Two steps',
        flow: { steps: [{ title: 'One' }, { title: 'Two' }] },
      },
    ],
  });
  run('npm', ['install', '--no-audit', '--no-fund', './pack', ...archives.map((name) => `./${name}`)]);
  for (const file of [
    'engine/LICENSE',
    'engine/NOTICE',
    'engine/licenses/lucide.txt',
    'cli/LICENSE',
    'cli/NOTICE',
  ])
    if (!existsSync(join(folder, 'node_modules/@proscenio', file)))
      throw new Error(`${file} is not in the package`);
  const expectFour = (out, output) => {
    const built = readdirSync(join(folder, out));
    if (built.length !== 4)
      throw new Error(`expected four files and got ${built.join(', ') || 'none'}\n${output}`);
  };
  expectFour('out', run('npx', ['proscenio', 'build', 'deck.json']));

  writeFileSync(
    join(folder, 'without-browser.mjs'),
    `import { deckFiles, loadTemplate, readJson } from '@proscenio/cli';
    import { build } from '@proscenio/engine';
    import { skiaArtist } from '@proscenio/skia';
    const options = { template: loadTemplate('acme', '.'), files: deckFiles('.') };
    const { outputs } = await build(readJson('deck.json'), skiaArtist, options);
    process.stdout.write(Object.keys(outputs).join());`,
  );
  const drawn = run('node', ['without-browser.mjs']);
  if (drawn !== 'html,review,pdf,pptx') throw new Error(`the artist without a browser made ${drawn}`);

  run('node', ['scripts/bundle.mjs', join(folder, 'bundle')], process.cwd());
  const licenses = readFileSync(join(folder, 'bundle/LICENSES.txt'), 'utf8');
  for (const text of ['Copyright', 'Apache License', 'Lucide', 'reveal.js'])
    if (!licenses.includes(text)) throw new Error(`the licenses of the bundle do not mention ${text}`);
  rmSync(join(folder, 'node_modules'), { recursive: true });
  rmSync(join(folder, 'proscenio.json'));
  const bundled = ['bundle/proscenio.mjs', 'build', 'deck.json', '--pack', 'pack', '--out', 'bundled'];
  expectFour('bundled', run('node', bundled));
  process.stdout.write('The packages and the bundle build a deck in another project\n');
} finally {
  rmSync(folder, { recursive: true, force: true });
}
