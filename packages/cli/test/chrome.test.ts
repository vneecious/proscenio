import { expect, it } from 'vitest';
import { chromeEnvironment } from '../src/chrome.js';

it('gives Chrome what it needs to open, and no key of the program that uses the package', () => {
  const needed = { PATH: '/usr/bin', HOME: '/root', LC_ALL: 'C', FONTCONFIG_FILE: '/fonts.conf' };
  const windows = { SystemRoot: 'C:/Windows', 'ProgramFiles(x86)': 'C:/Program Files (x86)' };
  const secret = { ANTHROPIC_API_KEY: 'key', DATABASE_URL: 'postgres://', PATH_TO_KEY: 'key' };
  expect(chromeEnvironment({ ...needed, ...windows, ...secret })).toEqual({ ...needed, ...windows });
});
