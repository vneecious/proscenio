/**
 * Writes packages/engine/src/cards/icon-paths.ts from a folder of Lucide icons. Run it only to add an icon to the list:
 *
 *   npm pack lucide-static && tar xzf lucide-static-*.tgz && node scripts/icons.mjs package/icons
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { svgToIcon } from '@proscenio/cli';

const ICONS =
  'arrow-right award barcode briefcase building-2 calendar-days camera chart-column check circle-check clock code coffee credit-card dollar-sign file-text flag folder gauge gift globe graduation-cap handshake heart house image layers leaf lightbulb link lock mail map-pin megaphone message-circle monitor moon mouse-pointer-click package package-check palette pen-tool phone play qr-code receipt refresh-cw rocket search settings shield-check shopping-basket shopping-cart smartphone star store sun target thumbs-up ticket trending-up trophy truck user users video wallet zap'.split(
    ' ',
  );

const folder = process.argv[2];
const entries = [];
for (const name of ICONS) {
  const svg = await readFile(`${folder}/${name}.svg`, 'utf8');
  // Every Lucide icon has the same line, so only the path is kept.
  const path = svgToIcon(svg, name)
    .shapes.map((shape) => shape.path)
    .join('');
  entries.push(`  '${name}': '${path}',`);
}
const HEADER = `/**
 * Icons from Lucide (https://lucide.dev), on a 24 x 24 grid, under the licenses in licenses/lucide.txt.
 * Written by scripts/icons.mjs. Do not edit.
 */`;
const target = fileURLToPath(new URL('../packages/engine/src/cards/icon-paths.ts', import.meta.url));
await writeFile(
  target,
  `${HEADER}\nexport const ICON_PATHS: Readonly<Record<string, string>> = {\n${entries.join('\n')}\n};\n`,
);
