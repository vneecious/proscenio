/** Icons a card can ask for by name: the built-in set, plus the ones a brand brings or redraws. */
import { z } from 'zod';
import { schemaError } from '../errors.js';
import { ICON_PATHS } from './icon-paths.js';

const icon = z.strictObject({
  /** Side of the square grid it was drawn on. */
  size: z.number().positive(),
  shapes: z
    .array(
      z.strictObject({
        path: z.string().regex(/^M[MLCZ\d. -]+$/, 'accepts only the absolute commands M, L, C and Z'),
        /** Thickness of the line. Without it, the shape is filled. */
        stroke: z.number().positive().optional(),
        evenOdd: z.boolean().optional(),
      }),
    )
    .min(1),
});
const iconsSchema = z.record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), icon);

export type Icon = z.infer<typeof icon>;
export type Icons = Readonly<Record<string, Icon>>;

export function parseIcons(input: unknown): Icons {
  const result = iconsSchema.safeParse(input);
  if (!result.success) throw schemaError('invalid icons', result.error.issues);
  return result.data;
}

export const BUILT_IN_ICONS: Icons = Object.fromEntries(
  Object.entries(ICON_PATHS).map(([name, path]) => [name, { size: 24, shapes: [{ path, stroke: 2 }] }]),
);
