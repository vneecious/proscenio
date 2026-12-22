/**
 * Writes cards/card.schema.json from the Zod schema, so that editors and AIs check a card while it is being written.
 * Runs after the build, because it reads the compiled schema.
 */
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { cardSchema } from '../dist/index.js';

const schema = z.toJSONSchema(cardSchema, { io: 'input' });
await writeFile(
  new URL('../cards/card.schema.json', import.meta.url),
  `${JSON.stringify(schema, null, 2)}\n`,
);
