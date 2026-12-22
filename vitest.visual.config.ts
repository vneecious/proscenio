import { defineConfig } from 'vitest/config';

/** Compares what the engine draws with approved pictures. Needs Chrome, and LibreOffice with pdftoppm for PowerPoint. */
export default defineConfig({
  test: { include: ['packages/*/test/**/*.visual.test.ts'], testTimeout: 300_000 },
});
