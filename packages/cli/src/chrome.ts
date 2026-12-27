/** The engine's Platform on Node.js, using the Chrome, Chromium or Edge already installed on the machine. */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import type { Platform } from '@proscenio/engine';
import { PNG } from 'pngjs';

const run = promisify(execFile);
const TIMEOUT = 120_000;
const MAX_OUTPUT = 256 * 1024 * 1024;
/** Sharp on a projector without making files heavy. */
const SCALE = 1.5;
/** Headless Chrome sometimes takes the picture before it gets to the height asked for. The extra part is cut off. */
const SPARE_HEIGHT = 240;

const COMMANDS = [
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
  'chrome.exe',
  'msedge.exe',
];
const INSTALL_PATHS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

/**
 * What Chrome and the scripts that open it need from the environment. It opens pages made from a deck, so it does not
 * get the rest, which can have the keys of the program that uses this package.
 */
const VARIABLES =
  /^(PATH|HOME|USER|LANG|LC_\w+|TZ|TMPDIR|TEMP|TMP|DISPLAY|XDG_\w+|FONTCONFIG_\w+|CHROMIUM_FLAGS|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAM\w+(\(X86\))?)$/i;

export function chromeEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([name]) => VARIABLES.test(name)));
}

export function findChrome(): string {
  const inPath = (process.env.PATH ?? '')
    .split(delimiter)
    .flatMap((folder) => COMMANDS.map((name) => join(folder, name)));
  const candidates = [process.env.CHROME, ...INSTALL_PATHS, ...inPath];
  const found = candidates.find((path) => path !== undefined && path !== '' && existsSync(path));
  if (!found)
    throw new Error(
      'Chrome, Chromium or Edge was not found. Set its path in the CHROME environment variable',
    );
  return found;
}

/** Opens a page once, with a clean profile, and hands over the working folder and what Chrome printed. */
async function openPage<T>(
  html: string,
  flagsFor: (folder: string) => string[],
  use: (folder: string, output: string) => Promise<T>,
): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'proscenio-'));
  try {
    const page = join(folder, 'page.html');
    await writeFile(page, html);
    // Chrome refuses to run as root with its sandbox, which is the usual case inside a container.
    const sandbox = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
    const flags = [
      '--headless=new',
      ...sandbox,
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      `--user-data-dir=${join(folder, 'profile')}`,
    ];
    const { stdout } = await run(findChrome(), [...flags, ...flagsFor(folder), pathToFileURL(page).href], {
      maxBuffer: MAX_OUTPUT,
      timeout: TIMEOUT,
      env: chromeEnvironment(process.env),
    });
    return await use(folder, stdout);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const ENTITIES: Record<string, string> = { quot: '"', lt: '<', gt: '>', nbsp: '\u00a0', amp: '&' };
const unescape = (text: string) =>
  text.replace(/&(quot|lt|gt|nbsp|amp);/g, (_, name: string) => ENTITIES[name]);

function cropHeight(bytes: Buffer, height: number): Buffer {
  const source = PNG.sync.read(bytes);
  const cropped = new PNG({ width: source.width, height });
  PNG.bitblt(source, cropped, 0, 0, source.width, height, 0, 0);
  return PNG.sync.write(cropped);
}

export const chromePlatform: Platform = {
  screenshot: (html, { width, height, transparent }) =>
    openPage(
      html,
      (folder) => [
        ...(transparent ? ['--default-background-color=00000000'] : []),
        `--window-size=${width},${height + SPARE_HEIGHT}`,
        `--force-device-scale-factor=${SCALE}`,
        `--screenshot=${join(folder, 'page.png')}`,
      ],
      async (folder) => cropHeight(await readFile(join(folder, 'page.png')), Math.round(height * SCALE)),
    ),
  printPdf: (html) =>
    openPage(
      html,
      (folder) => ['--no-pdf-header-footer', `--print-to-pdf=${join(folder, 'page.pdf')}`],
      (folder) => readFile(join(folder, 'page.pdf')),
    ),
  evaluate: (html) =>
    openPage(
      html,
      () => ['--virtual-time-budget=5000', '--dump-dom'],
      (_, dom) => {
        const result = /<body[^>]*\sdata-result="([^"]*)"/.exec(dom)?.[1];
        if (result === undefined) throw new Error('the page did not finish running in Chrome');
        return Promise.resolve(JSON.parse(unescape(result)) as unknown);
      },
    ),
};
