/** A deck: the slides somebody wants, as data. It says what goes on each slide, never where or how it is drawn. */
import { z } from 'zod';
import { stylesSchema } from '../template/template.js';

const theme = z.enum(['light', 'dark']);

export const slideSchema = z.looseObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'use lowercase letters, numbers and hyphens'),
  card: z.string(),
  theme: theme.optional(),
  notes: z.string().max(4000).optional(),
  style: stylesSchema.optional(),
});
export const deckSchema = z.strictObject({
  $schema: z.string().optional(),
  title: z.string().min(1).max(160),
  template: z.string().optional(),
  language: z.string().optional(),
  /** A draft has a mark on every page, in every format. Final when omitted. */
  status: z.enum(['draft', 'final']).optional(),
  theme: theme.optional(),
  /** Another set of official colors of the brand. The one of the cover when omitted. */
  palette: z.string().optional(),
  styles: stylesSchema.optional(),
  slides: z.array(slideSchema).min(1),
});

/** Keys every slide has, whatever its card. */
export const SLIDE_KEYS = ['id', 'card', 'theme', 'notes', 'style'] as const;

export type Slide = z.infer<typeof slideSchema>;
export type Deck = z.infer<typeof deckSchema>;
