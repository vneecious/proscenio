/**
 * Compares the PDF drawn without a browser with the pictures approved for Chrome, so that both stay the same drawing.
 * The pictures are of the cli, whose test approves new ones.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deckFiles, loadTemplate, readJson } from '@proscenio/cli';
import { build } from '@proscenio/engine';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { skiaArtist } from '../src/index.js';

const APPROVED = 'packages/cli/test/approved';
const SLIDES = 11;
/** The same as in the test of the cli. */
const RESOLUTION = '48';
const TOLERANCE = 0.01;
const folder = mkdtempSync(join(tmpdir(), 'proscenio-skia-'));

beforeAll(async () => {
  const { outputs } = await build(readJson('examples/launch.json'), skiaArtist, {
    template: loadTemplate('pirilume', 'examples'),
    files: deckFiles('examples'),
    formats: ['pdf'],
  });
  const file = join(folder, 'pdf.pdf');
  writeFileSync(file, outputs.pdf!);
  execFileSync('pdftoppm', ['-r', RESOLUTION, '-png', file, join(folder, 'pdf')]);
});
afterAll(() => rmSync(folder, { recursive: true }));

it.each(Array.from({ length: SLIDES }, (_, i) => i + 1))('draws slide %i as Chrome does', (slide) => {
  const name = `pdf-${String(slide).padStart(2, '0')}.png`;
  const drawn = PNG.sync.read(readFileSync(join(folder, name)));
  const approved = PNG.sync.read(readFileSync(join(APPROVED, name)));
  const { width, height } = approved;
  expect([drawn.width, drawn.height]).toEqual([width, height]);
  const changed = pixelmatch(drawn.data, approved.data, undefined, width, height, { threshold: 0.2 });
  expect(changed / (width * height)).toBeLessThanOrEqual(TOLERANCE);
});
