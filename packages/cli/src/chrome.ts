/** The engine's Platform on Node.js, using the Chrome, Chromium or Edge already installed on the machine. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import type { Platform } from '@proscenio/engine';

const TIMEOUT = 120_000;
/** How long Chrome has to close by itself. */
const CLOSE_TIMEOUT = 5_000;
/** Sharp on a projector without making files heavy. */
const SCALE = 1.5;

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

const ignore = () => undefined;

type Send = <T = unknown>(method: string, params?: object, sessionId?: string) => Promise<T>;

interface Answer {
  id?: number;
  result?: unknown;
  error?: { message: string };
}

/**
 * Opens Chrome once and lends it to `use`, which can draw as many pages as it needs. Opening it is what takes the most
 * time, by far. It talks through pipes that only this process has, so there is no port for another program to use, and
 * Chrome closes by itself if this process ends.
 */
export async function withChrome<T>(use: (platform: Platform) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'proscenio-'));
  // Chrome refuses to run as root with its sandbox, which is the usual case inside a container.
  const sandbox = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
  try {
    const chrome = spawn(
      findChrome(),
      [
        '--headless=new',
        ...sandbox,
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        `--user-data-dir=${join(folder, 'profile')}`,
        '--remote-debugging-pipe',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: chromeEnvironment(process.env) },
    );
    const closed = new Promise<void>((resolve) => {
      chrome.once('exit', () => resolve());
      chrome.once('error', () => resolve());
    });
    const send = connect(chrome.stdio[3] as Writable, chrome.stdio[4] as Readable, closed);
    try {
      return await use(createPlatform(send, folder));
    } finally {
      const timer = setTimeout(() => chrome.kill('SIGKILL'), CLOSE_TIMEOUT);
      send('Browser.close').catch(() => chrome.kill('SIGKILL'));
      await closed;
      clearTimeout(timer);
    }
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** Sends commands of the DevTools protocol, each one ended by a zero byte, and waits for their answers. */
function connect(input: Writable, output: Readable, closed: Promise<void>): Send {
  const waiting = new Map<number, (answer: Answer) => void>();
  let isClosed = false;
  let lastId = 0;
  let parts: Buffer[] = [];

  output.on('data', (data: Buffer) => {
    let start = 0;
    for (let end = data.indexOf(0); end !== -1; end = data.indexOf(0, start)) {
      const message = Buffer.concat([...parts, data.subarray(start, end)]).toString('utf8');
      parts = [];
      start = end + 1;
      const answer = JSON.parse(message) as Answer;
      // The others are events, which nothing here needs.
      if (answer.id !== undefined) waiting.get(answer.id)?.(answer);
    }
    parts.push(data.subarray(start));
  });
  // When Chrome closes, whoever is waiting hears it below.
  input.on('error', ignore);
  output.on('error', ignore);
  void closed.then(() => {
    isClosed = true;
    for (const answer of [...waiting.values()]) answer({ error: { message: 'Chrome closed' } });
  });

  return <T>(method: string, params: object = {}, sessionId?: string) =>
    new Promise<T>((resolve, reject) => {
      if (isClosed) return reject(new Error(`${method}: Chrome closed`));
      const id = ++lastId;
      const finish = ({ result, error }: Answer) => {
        clearTimeout(timer);
        waiting.delete(id);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result as T);
      };
      const timer = setTimeout(() => finish({ error: { message: 'Chrome took too long' } }), TIMEOUT);
      waiting.set(id, finish);
      input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
}

/** What a page does before it is ready. It runs in the page. */
const LOADED = `new Promise((resolve) => {
  const ready = () => document.fonts.ready.then(() => resolve());
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready);
})`;
const RESULT = `new Promise((resolve) => {
  const read = () => document.body?.dataset.result;
  if (read() !== undefined) return resolve(read());
  new MutationObserver((_, observer) => {
    if (read() === undefined) return;
    observer.disconnect();
    resolve(read());
  }).observe(document, { subtree: true, childList: true, attributeFilter: ['data-result'] });
})`;

interface Page {
  send: <T = unknown>(method: string, params?: object) => Promise<T>;
  run: (promise: string) => Promise<unknown>;
}

function createPlatform(send: Send, folder: string): Platform {
  let pages = 0;

  /** Each page has a profile of its own, so that nothing goes from one to another. */
  async function openPage<T>(html: string, size: object | null, use: (page: Page) => Promise<T>): Promise<T> {
    const file = join(folder, `page-${++pages}.html`);
    await writeFile(file, html);
    const { browserContextId } = await send<{ browserContextId: string }>('Target.createBrowserContext');
    try {
      const { targetId } = await send<{ targetId: string }>('Target.createTarget', {
        url: 'about:blank',
        browserContextId,
      });
      const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', {
        targetId,
        flatten: true,
      });
      const page: Page = {
        send: (method, params) => send(method, params, sessionId),
        async run(expression) {
          const { result, exceptionDetails } = await page.send<{
            result: { value?: unknown };
            exceptionDetails?: { text: string };
          }>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (exceptionDetails) throw new Error(`the page failed in Chrome: ${exceptionDetails.text}`);
          return result.value;
        },
      };
      if (size) await page.send('Emulation.setDeviceMetricsOverride', size);
      const { errorText } = await page.send<{ errorText?: string }>('Page.navigate', {
        url: pathToFileURL(file).href,
      });
      if (errorText) throw new Error(`Chrome did not open the page: ${errorText}`);
      await page.run(LOADED);
      return await use(page);
    } finally {
      // When Chrome closed, the error that matters is the one before this.
      await send('Target.disposeBrowserContext', { browserContextId }).catch(ignore);
      await rm(file, { force: true });
    }
  }

  return {
    screenshot: (html, { width, height, transparent }) =>
      openPage(html, { width, height, deviceScaleFactor: SCALE, mobile: false }, async (page) => {
        if (transparent)
          await page.send('Emulation.setDefaultBackgroundColorOverride', {
            color: { r: 0, g: 0, b: 0, a: 0 },
          });
        const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
        return Buffer.from(data, 'base64');
      }),
    printPdf: (html) =>
      openPage(html, null, async (page) => {
        const { data } = await page.send<{ data: string }>('Page.printToPDF', {
          printBackground: true,
          preferCSSPageSize: true,
        });
        return Buffer.from(data, 'base64');
      }),
    evaluate: (html) =>
      openPage(html, null, async (page) => JSON.parse(String(await page.run(RESULT))) as unknown),
  };
}
