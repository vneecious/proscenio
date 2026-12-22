/**
 * Puts the command, the engine and everything they depend on in one file that needs only Node.js, for tools that cannot
 * install packages. The licenses of the packages inside go beside it. Run it after the build:
 * npm run bundle -- <folder>
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const out = process.argv[2] ?? 'bundle';
mkdirSync(out, { recursive: true });
const { metafile } = await build({
  entryPoints: ['packages/cli/dist/main.js'],
  outfile: join(out, 'proscenio.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: true,
  legalComments: 'none',
  metafile: true,
  // Packages written for require() keep working inside a module.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});

/** "a/node_modules/@scope/name/lib/x.js" is in the package at "a/node_modules/@scope/name". */
const packageOf = (path) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1];
// Reveal.js is already text inside the engine, so it does not show up as a file of the bundle.
const folders = new Set(['node_modules/reveal.js', ...Object.keys(metafile.inputs).map(packageOf)]);
folders.delete(undefined);

const notices = [...folders].sort().map((folder) => {
  const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const file = readdirSync(folder).find((entry) => /^licen[cs]e/i.test(entry));
  const text = file ? readFileSync(join(folder, file), 'utf8').trim() : `License: ${license}`;
  return `${name} ${version}\n\n${text}`;
});
notices.unshift(['NOTICE', 'LICENSE'].map((file) => readFileSync(file, 'utf8').trim()).join('\n\n'));
const own = join('packages', 'engine', 'licenses');
if (existsSync(own))
  for (const file of readdirSync(own))
    notices.push(`${file.replace(/\.txt$/, '')}\n\n${readFileSync(join(own, file), 'utf8').trim()}`);
writeFileSync(join(out, 'LICENSES.txt'), `${notices.join(`\n\n${'-'.repeat(80)}\n\n`)}\n`);
process.stdout.write(`${join(out, 'proscenio.mjs')}\n`);
