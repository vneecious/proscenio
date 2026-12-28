/**
 * Compares the example deck, as PDF and as PowerPoint, with pictures somebody looked at and approved. After a wanted
 * change, look at `test-results` and run with APPROVE=1 to accept the new ones.
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { deckFiles, loadTemplate, readJson, withChrome } from '@proscenio/cli';
import { build } from '@proscenio/engine';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it } from 'vitest';

const APPROVED = 'packages/cli/test/approved';
const RESULTS = 'test-results';
const SLIDES = 11;
const RESOLUTION = '48';
/** Share of pixels that may differ: another version of Chrome or LibreOffice draws the edges of letters differently. */
const TOLERANCE = 0.01;

const picture = (output: string, slide: number) => `${output}-${String(slide).padStart(2, '0')}.png`;
const split = (pdf: string, output: string) =>
  execFileSync('pdftoppm', ['-r', RESOLUTION, '-png', pdf, join(RESULTS, output)]);

beforeAll(async () => {
  rmSync(RESULTS, { recursive: true, force: true });
  mkdirSync(RESULTS);
  const { outputs } = await withChrome((chrome) =>
    build(readJson('examples/launch.json'), chrome, {
      template: loadTemplate('pirilume', 'examples'),
      files: deckFiles('examples'),
      formats: ['pdf', 'pptx'],
    }),
  );
  writeFileSync(join(RESULTS, 'pdf.pdf'), outputs.pdf!);
  split(join(RESULTS, 'pdf.pdf'), 'pdf');
  writeFileSync(join(RESULTS, 'pptx.pptx'), outputs.pptx!);
  const toPdf = ['--headless', '--convert-to', 'pdf', '--outdir', RESULTS, join(RESULTS, 'pptx.pptx')];
  execFileSync('soffice', toPdf, {
    env: { ...process.env, FONTCONFIG_FILE: resolve('packages/cli/test/fonts.conf') },
  });
  split(join(RESULTS, 'pptx.pdf'), 'pptx');
}, 300_000);

describe.each(['pdf', 'pptx'])('%s', (output) => {
  it('has every slide', () => {
    expect(readdirSync(RESULTS).filter((name) => name.startsWith(`${output}-`))).toHaveLength(SLIDES);
  });

  it.each(Array.from({ length: SLIDES }, (_, i) => i + 1))('draws slide %i as approved', (slide) => {
    const name = picture(output, slide);
    if (process.env.APPROVE) copyFileSync(join(RESULTS, name), join(APPROVED, name));
    if (!existsSync(join(APPROVED, name))) throw new Error(`${name} was never approved. Run with APPROVE=1`);
    const drawn = PNG.sync.read(readFileSync(join(RESULTS, name)));
    const approved = PNG.sync.read(readFileSync(join(APPROVED, name)));
    const { width, height } = approved;
    expect([drawn.width, drawn.height]).toEqual([width, height]);
    const diff = new PNG({ width, height });
    const changed = pixelmatch(drawn.data, approved.data, diff.data, width, height, { threshold: 0.2 });
    const share = changed / (width * height);
    if (share > TOLERANCE) writeFileSync(join(RESULTS, `diff-${name}`), PNG.sync.write(diff));
    expect(share).toBeLessThanOrEqual(TOLERANCE);
  });
});
