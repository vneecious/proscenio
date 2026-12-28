import { PNG } from 'pngjs';
import { expect, it, vi } from 'vitest';
import { chromeEnvironment, withChrome } from '../src/chrome.js';

// The first time that a machine opens Chrome can take many seconds, as on a new runner of the CI.
vi.setConfig({ testTimeout: 60_000 });

it('gives Chrome what it needs to open, and no key of the program that uses the package', () => {
  const needed = { PATH: '/usr/bin', HOME: '/root', LC_ALL: 'C', FONTCONFIG_FILE: '/fonts.conf' };
  const windows = { SystemRoot: 'C:/Windows', 'ProgramFiles(x86)': 'C:/Program Files (x86)' };
  const secret = { ANTHROPIC_API_KEY: 'key', DATABASE_URL: 'postgres://', PATH_TO_KEY: 'key' };
  expect(chromeEnvironment({ ...needed, ...windows, ...secret })).toEqual({ ...needed, ...windows });
});

it('draws many pages with one Chrome', async () => {
  const [picture, clear, result, pdf] = await withChrome(async (chrome) => [
    await chrome.screenshot('<style>*{margin:0}</style><body style="background:#ff0000">', {
      width: 40,
      height: 20,
    }),
    await chrome.screenshot('<p></p>', { width: 40, height: 20, transparent: true }),
    await chrome.evaluate(
      `<body><script>setTimeout(() => (document.body.dataset.result = '["\u00e3 & <b>"]'), 50)</script>`,
    ),
    await chrome.printPdf('<p>One</p>'),
  ]);
  const red = PNG.sync.read(Buffer.from(picture));
  expect([red.width, red.height, ...red.data.subarray(0, 4)]).toEqual([60, 30, 255, 0, 0, 255]);
  expect(PNG.sync.read(Buffer.from(clear)).data[3]).toBe(0);
  expect(result).toEqual(['\u00e3 & <b>']);
  expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-');
});

it('says what broke, and closes', async () => {
  await expect(withChrome(() => Promise.reject(new Error('it broke')))).rejects.toThrow('it broke');
});
