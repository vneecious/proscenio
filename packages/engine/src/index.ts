export {
  baseTemplate,
  build,
  builtInRegistry,
  check,
  OUTPUT_FORMATS,
  type BuildOptions,
  type BuildResult,
  type OutputFormat,
} from './engine.js';
export type { Platform } from './platform.js';
export { InputError, type Problem } from './errors.js';

export {
  brandSchema,
  createBrand,
  extendBrand,
  parseBrand,
  type Brand,
  type BrandAssets,
  type BrandData,
  type BrandMark,
  type MeasuredFonts,
} from './brand/brand.js';
export {
  CARD_FORMAT,
  cardSchema,
  type Card,
  type ComponentCard,
  type FrameCard,
  type Node,
  type SlideCard,
} from './cards/card.js';
export type { Field, Fields, Option, Options } from './cards/fields.js';
export { type Icon, type Icons } from './cards/icons.js';
export { CardRegistry, parseCard } from './cards/registry.js';
export { deckJsonSchema, describeCards } from './cards/describe.js';
export { proveCard, type CardProof } from './cards/prove.js';

export type { CheckResult, DeckFiles } from './deck/check.js';
export { deckSchema, type Deck, type Slide } from './deck/deck.js';
export { describeAddress, read } from './deck/address.js';
export { applyEdit, editSchema, EVERYTHING, type Change, type Edit } from './deck/edit.js';

export {
  createTemplate,
  parseTemplate,
  templateSchema,
  type Template,
  type TemplateData,
} from './template/template.js';
export { templateFromDeck } from './template/from-deck.js';
export { PAGE, type Scene, type SceneElement } from './layout/scene.js';
export { MEASURED_CHARACTERS } from './text/measure.js';
