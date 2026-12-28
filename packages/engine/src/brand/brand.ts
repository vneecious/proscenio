/**
 * A brand is only data: colors, fonts, logo, sizes and usage guidelines. Whoever creates one says what they know and
 * the engine derives the rest. The minimum is a name and one color.
 */
import { parseIcons, type Icons } from '../cards/icons.js';
import { z } from 'zod';
import { InputError, schemaError } from '../errors.js';
import { BACKGROUNDS } from '../layout/scene.js';
import { ARIAL } from '../text/arial-metrics.js';
import type { FamilyMetrics, FontMetrics } from '../text/measure.js';
import { fromBase64 } from '../render/bytes.js';
import { imageSize } from '../render/image.js';
import { contrast, legibleOn, mix, textOn } from './colors.js';
import { forbidsEmbedding, readOfficeFont, type OfficeFont, type OfficeFontFile } from './office-fonts.js';

const INK = '#0b1016';
const WHITE = '#ffffff';
const MINIMUM_CONTRAST = 4.5;

// These values end up inside CSS and SVG, so only well-formed ones are accepted.
const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'use the #rrggbb format');
const background = z.union([color, z.tuple([color, color, color])]);
const fontName = z
  .string()
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,60}$/u, 'use only letters, numbers and spaces');
const themeColor = z.union([
  color,
  z.enum(['accent', 'text', 'box', 'border', 'neutral', 'onAccent', 'coverText']),
]);

const themeOverrides = z.strictObject({
  text: color.optional(),
  muted: color.optional(),
  box: color.optional(),
  border: color.optional(),
  onAccent: color.optional(),
  accentText: color.optional(),
  neutral: color.optional(),
  tableHeader: color.optional(),
  onTableHeader: color.optional(),
  group: color.optional(),
  code: color.optional(),
  onCode: color.optional(),
  coverText: color.optional(),
  coverMuted: color.optional(),
  series: z
    .array(color)
    .min(2)
    .max(5)
    .optional()
    .describe('Colors that tell series and categories apart, in order'),
  logo: z.enum(['onDark', 'onLight']).optional(),
});

const paint = {
  color: themeColor.optional(),
  stroke: themeColor.optional(),
  strokeWidth: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
};
const shape = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('circle'), x: z.number(), y: z.number(), r: z.number(), ...paint }),
  z.strictObject({
    kind: z.literal('rect'),
    x: z.number(),
    y: z.number(),
    w: z.number(),
    h: z.number(),
    radius: z.number().optional(),
    ...paint,
  }),
  z.strictObject({
    kind: z.literal('polygon'),
    points: z
      .array(z.tuple([z.number(), z.number()]))
      .min(3)
      .max(24),
    ...paint,
  }),
]);
const art = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('shapes'), shapes: z.array(shape).min(1).max(80) }),
  z.strictObject({
    type: z.literal('image'),
    file: z.string(),
    x: z.number(),
    y: z.number(),
    w: z.number(),
    h: z.number(),
  }),
]);

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** An opening page with its own colors, for brands with more than one cover or divider. */
const opening = z.strictObject({
  background: background.describe('One color, or three for a vertical gradient'),
  text: color.optional().describe('The most legible one when omitted'),
  muted: color.optional(),
  accent: color
    .optional()
    .describe('What stands out on this page. Lines, boxes, tables and charts are then derived for it too'),
  logo: z.enum(['onDark', 'onLight']).optional(),
  art: art.optional(),
  palette: z.string().optional().describe('Palette of the whole deck when this page opens it'),
});

/** A picture with a version for each kind of background, like the logo. */
const mark = z
  .strictObject({
    onDark: z.string().optional().describe('PNG or JPG file used over dark backgrounds'),
    onLight: z.string().optional().describe('PNG or JPG file used over light backgrounds'),
    alt: z.string().min(1).describe('What it is, for people who cannot see it'),
  })
  .refine(({ onDark, onLight }) => onDark ?? onLight, 'needs onDark or onLight');

const colors = z.strictObject({
  accent: color.describe('The main color. It marks one thing per slide'),
  accentPage: color
    .optional()
    .describe('Fills the pages with a single idea, when the accent is too bright to cover a whole page'),
  light: background.optional().describe('Page background of the light theme'),
  dark: background.optional().describe('Page background of the dark theme'),
  coverLight: background.optional(),
  coverDark: background.optional(),
  coverAccent: color
    .optional()
    .describe('What stands out on the cover, the dividers and the closing, when it is not the accent'),
  lightOverrides: themeOverrides.optional().describe('Replaces derived colors, only when really needed'),
  darkOverrides: themeOverrides.optional(),
});
const pageArt = z.strictObject({
  cover: art.optional(),
  section: art.optional(),
  closing: art.optional(),
});

/** Names the colors of the brand itself, for a deck that does not want the palette of its cover. */
export const DEFAULT_PALETTE = 'default';
const palette = z.strictObject({
  purpose: z.string().optional().describe('When to use it, written for the AI that creates decks'),
  colors: colors.partial().describe('Only what changes. The rest stays as in the brand'),
  art: pageArt.optional(),
});

/** What a person, or an AI on their behalf, writes to describe a brand. */
export const brandSchema = z.strictObject({
  id: z.string().optional(),
  name: z.string().min(1),
  language: z.string().optional().describe('BCP 47 tag, such as "en" or "pt-BR"'),
  mode: z.enum(['light', 'dark']).optional().describe('Theme used when a deck does not choose one'),
  colors,
  palettes: z
    .record(z.string().regex(NAME, 'use names such as "summer"'), palette)
    .refine(
      (palettes) => !(DEFAULT_PALETTE in palettes),
      `"${DEFAULT_PALETTE}" means the colors of the brand`,
    )
    .optional()
    .describe('Other official colors of the brand, each for a whole deck'),
  fonts: z
    .strictObject({
      family: fontName.optional(),
      heading: fontName.optional(),
      mono: fontName.optional(),
      office: fontName
        .optional()
        .describe('Font of the whole PowerPoint file. The fonts of the brand when omitted'),
      officeMono: fontName.optional(),
      officeFiles: z
        .array(z.strictObject({ family: fontName, bold: z.boolean().optional(), file: z.string() }))
        .refine(
          (files) =>
            new Set(files.map(({ family, bold }) => `${family}|${bold ?? false}`)).size === files.length,
          'has the same face twice',
        )
        .optional()
        .describe('TrueType files (.ttf), regular and bold, that go inside the PowerPoint file'),
      web: z.boolean().optional().describe('Loads the families from Google Fonts instead of files'),
      files: z
        .array(
          z.strictObject({
            family: fontName,
            weight: z.string().regex(/^\d{3}( \d{3,4})?$/),
            file: z.string(),
            range: z
              .string()
              .regex(/^[U+0-9A-F,\- ]+$/i)
              .optional(),
          }),
        )
        .optional(),
    })
    .optional(),
  logo: z
    .strictObject({
      onDark: z.string().optional().describe('SVG file used over dark backgrounds'),
      onLight: z.string().optional().describe('SVG file used over light backgrounds'),
      coverHeight: z.number().positive().optional(),
      clearance: z.number().min(0).optional().describe('Free space around the logo'),
      ratio: z.number().positive().optional(),
    })
    .refine((logo) => logo.onDark ?? logo.onLight, 'needs onDark or onLight')
    .optional(),
  sizes: z
    .strictObject({
      title: z.number().min(20).max(72).optional(),
      body: z.number().min(12).max(32).optional(),
      small: z.number().min(12).max(28).optional(),
      cover: z.number().min(32).max(140).optional(),
      section: z.number().min(32).max(120).optional(),
      corner: z.number().min(0).max(60).optional(),
      grow: z
        .array(z.number().min(0).max(12))
        .min(1)
        .optional()
        .describe('Text growth to try on sparse slides'),
    })
    .optional(),
  art: pageArt.optional().describe('Artwork behind the opening pages'),
  openings: z
    .record(z.string().regex(NAME, 'use names such as "night-cover"'), opening)
    .refine((openings) => !BACKGROUNDS.some((name) => name in openings), 'cannot reuse a built-in name')
    .optional()
    .describe('More opening pages. A card asks for one by name in its background'),
  marks: z
    .record(z.string().regex(NAME, 'use names such as "partner-logo"'), mark)
    .optional()
    .describe('More pictures that cards place by name, such as a signature on the side of the page'),
  guidelines: z.array(z.string()).optional().describe('Rules of use, written for the AI that creates decks'),
});

/** What somebody else adds to a brand, such as the client for whom a deck is made. */
const additionsSchema = brandSchema.pick({ openings: true, marks: true });

export type BrandData = z.infer<typeof brandSchema>;
export type BrandArt = z.infer<typeof art>;

/** An opening page of the brand: what changes in the theme, and the artwork. */
export interface BrandOpening {
  theme: Pick<Theme, 'coverBackground' | 'coverText' | 'coverMuted' | 'logo'> & Partial<Theme>;
  /** It has an accent, so every color of the theme is for this page, as in an ordinary one. */
  isComplete: boolean;
  art?: BrandArt;
  /** Palette of the whole deck when this page opens it. */
  palette?: string;
}

/** Other official colors of the brand: what changes in it when a deck uses them. */
export interface BrandPalette extends Pick<Brand, 'themes' | 'art'> {
  purpose?: string;
}

export type ThemeMode = 'light' | 'dark';
type Gradient = [string, string, string];

export type LogoVersion = 'onDark' | 'onLight';

export interface Theme {
  background: Gradient;
  coverBackground: Gradient;
  text: string;
  muted: string;
  box: string;
  border: string;
  accent: string;
  onAccent: string;
  /** Fills the pages with the accent background. */
  accentPage: string;
  onAccentPage: string;
  accentText: string;
  neutral: string;
  tableHeader: string;
  onTableHeader: string;
  group: string;
  code: string;
  onCode: string;
  coverText: string;
  coverMuted: string;
  /** Colors that tell series and categories apart, in order. The ones a brand leaves out are derived. */
  series: string[];
  /** Version of the logo for the cover. A dark cover may open a deck of light pages, so each kind of page has its own. */
  logo: LogoVersion;
  pageLogo: LogoVersion;
  accentPageLogo: LogoVersion;
  /** Every color for the cover, the dividers and the closing, when the brand says what stands out on them. */
  onCover?: Theme;
}

export interface BrandSizes {
  title: number;
  body: number;
  small: number;
  cover: number;
  section: number;
  corner: number;
  grow: number[];
}

export interface BrandLogo {
  onDark: string;
  onLight: string;
  coverHeight: number;
  clearance: number;
  ratio: number;
}

/** One version of a mark, ready to be drawn. */
export interface MarkPicture {
  bytes: Uint8Array;
  /** Width divided by height. */
  ratio: number;
}
export type BrandMark = Record<LogoVersion, MarkPicture> & { alt: string };

/** Reads the brand's own files: fonts, logo and artwork. */
export interface BrandAssets {
  text(file: string): string;
  base64(file: string): string;
}

export interface Brand {
  name: string;
  language: string;
  mode: ThemeMode;
  themes: Record<ThemeMode, Theme>;
  sizes: BrandSizes;
  fonts: Required<Omit<NonNullable<BrandData['fonts']>, 'heading' | 'web' | 'officeFiles'>> & {
    heading?: string;
    /** Font of the titles in PowerPoint. */
    officeHeading: string;
    web: boolean;
  };
  /** Faces that go inside the PowerPoint file. */
  officeFonts: OfficeFont[];
  logo: BrandLogo | null;
  art: NonNullable<BrandData['art']>;
  openings: Record<string, BrandOpening>;
  marks: Record<string, BrandMark>;
  palettes: Record<string, BrandPalette>;
  guidelines: string[];
  metrics: FontMetrics;
  /** Icons this brand brings or redraws. */
  icons: Icons;
  assets: BrandAssets;
  /** Contrast below the recommendation. Nothing given by the person is ever replaced, only warned about. */
  warnings: string[];
}

/** The version of the logo that is legible over a background. */
const logoOver = (background: string): LogoVersion => (textOn(background) === WHITE ? 'onDark' : 'onLight');

/** Backgrounds are three-stop vertical gradients. A single color becomes three equal stops. */
const asGradient = (value: string | Gradient): Gradient =>
  Array.isArray(value) ? value : [value, value, value];

function deriveTheme(
  { accent, accentPage = accent }: Pick<BrandData['colors'], 'accent' | 'accentPage'>,
  page: Gradient,
  cover: Gradient,
  isDark: boolean,
  overrides?: BrandData['colors']['lightOverrides'],
): Theme {
  const base = page[1];
  const edge = mix(isDark ? WHITE : INK, accent, 0.3);
  const text = isDark ? WHITE : mix(INK, accent, 0.05);
  const tableHeader = isDark ? mix(base, WHITE, 0.13) : mix(INK, accent, 0.12);
  const coverText = textOn(cover[1]);
  return {
    background: page,
    coverBackground: cover,
    text,
    muted: legibleOn(mix(text, base, 0.28), base, 6),
    box: isDark ? mix(base, mix(accent, WHITE, 0.5), 0.09) : mix(base, accent, 0.09),
    border: mix(base, edge, 0.2),
    accent,
    onAccent: textOn(accent),
    accentPage,
    onAccentPage: overrides?.onAccent && accentPage === accent ? overrides.onAccent : textOn(accentPage),
    accentText: legibleOn(accent, base),
    neutral: mix(base, edge, 0.42),
    tableHeader,
    onTableHeader: textOn(tableHeader),
    group: mix(base, accent, isDark ? 0.06 : 0.1),
    code: isDark ? mix(base, '#000000', 0.45) : mix(base, INK, 0.04),
    onCode: isDark ? '#e6ebe8' : text,
    coverText,
    coverMuted: mix(coverText, cover[1], 0.2),
    series: [],
    logo: logoOver(cover[1]),
    pageLogo: overrides?.logo ?? logoOver(base),
    accentPageLogo: overrides?.logo ?? logoOver(accentPage),
    ...overrides,
  };
}

/** The colors of a page that has its own background and its own accent. */
const derivePage = (accent: string, page: Gradient): Theme =>
  deriveTheme({ accent }, page, page, logoOver(page[1]) === 'onDark');

function createOpening({
  background,
  text,
  muted,
  accent,
  logo,
  art,
  palette,
}: z.infer<typeof opening>): BrandOpening {
  const page = asGradient(background);
  const coverText = text ?? textOn(page[1]);
  const isLight = contrast(coverText, '#000000') > contrast(coverText, WHITE);
  const coverMuted = muted ?? mix(coverText, page[1], 0.2);
  const own: BrandOpening['theme'] = {
    coverBackground: page,
    coverText,
    coverMuted,
    logo: logo ?? (isLight ? 'onDark' : 'onLight'),
  };
  return {
    theme: accent
      ? { ...derivePage(accent, page), ...own, ...(text && { text }), ...(muted && { muted }) }
      : own,
    isComplete: accent !== undefined,
    art,
    palette,
  };
}

function checkOpeningPalettes(openings: Brand['openings'], brand: Pick<Brand, 'name' | 'palettes'>): void {
  for (const [name, { palette }] of Object.entries(openings)) {
    if (palette !== undefined && !Object.hasOwn(brand.palettes, palette))
      throw new InputError(`opening "${name}" ${unknownPalette(palette, brand)}`);
  }
}

const openingWarnings = (openings: Brand['openings']): string[] =>
  Object.entries(openings).flatMap(([name, { theme }]) => {
    const ratio = contrast(theme.coverText, theme.coverBackground[1]);
    return ratio < MINIMUM_CONTRAST
      ? [`opening ${name}: text has contrast ${ratio.toFixed(1)}, and ${MINIMUM_CONTRAST} is recommended`]
      : [];
  });

function contrastWarnings(themes: Record<ThemeMode, Theme>): string[] {
  const warnings: string[] = [];
  for (const [mode, t] of Object.entries(themes)) {
    const pairs: [string, string, string][] = [
      ['text on background', t.text, t.background[2]],
      ['muted on background', t.muted, t.background[2]],
      ['onAccent on accent', t.onAccent, t.accent],
      ['text on box', t.text, t.box],
      ['onTableHeader on tableHeader', t.onTableHeader, t.tableHeader],
    ];
    for (const [label, front, back] of pairs) {
      const ratio = contrast(front, back);
      if (ratio < MINIMUM_CONTRAST)
        warnings.push(
          `${mode} theme: ${label} has contrast ${ratio.toFixed(1)}, and ${MINIMUM_CONTRAST} is recommended`,
        );
    }
  }
  return warnings;
}

function createThemes(colors: BrandData['colors']): Record<ThemeMode, Theme> {
  const light = asGradient(colors.light ?? WHITE);
  const dark = asGradient(colors.dark ?? mix('#0c0f13', colors.accent, 0.07));
  const { coverAccent } = colors;
  const withCover = (theme: Theme): Theme =>
    coverAccent ? { ...theme, onCover: derivePage(coverAccent, theme.coverBackground) } : theme;
  return {
    light: withCover(
      deriveTheme(colors, light, asGradient(colors.coverLight ?? light), false, colors.lightOverrides),
    ),
    dark: withCover(
      deriveTheme(colors, dark, asGradient(colors.coverDark ?? dark), true, colors.darkOverrides),
    ),
  };
}

/** Goes through the same derivation as the brand, so that what depends on a changed color follows it. */
function createPalette(
  { purpose, colors, art }: z.infer<typeof palette>,
  brand: Pick<BrandData, 'colors' | 'art'>,
): BrandPalette {
  const themes = createThemes({
    ...brand.colors,
    ...colors,
    lightOverrides: { ...brand.colors.lightOverrides, ...colors.lightOverrides },
    darkOverrides: { ...brand.colors.darkOverrides, ...colors.darkOverrides },
  });
  return { purpose, themes, art: { ...brand.art, ...art } };
}

/** The brand in the colors of one of its palettes. The only place where they are swapped. */
export function inPalette(brand: Brand, name: string | undefined): Brand {
  if (name === undefined || name === DEFAULT_PALETTE) return brand;
  if (!Object.hasOwn(brand.palettes, name)) throw new InputError(unknownPalette(name, brand));
  const { themes, art } = brand.palettes[name];
  return { ...brand, themes, art };
}

export const paletteNames = ({ palettes }: Pick<Brand, 'palettes'>): string[] =>
  Object.keys(palettes).length ? [DEFAULT_PALETTE, ...Object.keys(palettes)] : [];

export function unknownPalette(name: string, brand: Pick<Brand, 'name' | 'palettes'>): string {
  const names = paletteNames(brand);
  return `asks for the palette "${name}", which the brand ${brand.name} does not have. ${
    names.length ? `Use: ${names.join(', ')}` : 'It has none'
  }`;
}

/** Arial with some slack: used when the brand font was not measured, so we never promise a fit we cannot keep. */
function paddedArial(): FamilyMetrics {
  const pad = (table: Record<string, number>) =>
    Object.fromEntries(Object.entries(table).map(([char, width]) => [char, width * 1.08]));
  const [regular, bold] = [pad(ARIAL[400]), pad(ARIAL[700])];
  return { 400: regular, 500: regular, 600: bold, 700: bold };
}

function svgAspectRatio(svg: string): number {
  const viewBox = /viewBox="([^"]+)"/
    .exec(svg)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (viewBox?.length !== 4)
    throw schemaError('logo', [{ path: ['logo'], message: 'must be an SVG with a viewBox' }]);
  return viewBox[2] / viewBox[3];
}

function prepareLogo(logo: NonNullable<BrandData['logo']>, assets: BrandAssets): BrandLogo {
  const onDark = (logo.onDark ?? logo.onLight)!;
  return {
    onDark,
    onLight: logo.onLight ?? onDark,
    coverHeight: logo.coverHeight ?? 34,
    clearance: logo.clearance ?? 16,
    ratio: logo.ratio ?? svgAspectRatio(assets.text(onDark)),
  };
}

function prepareMark(
  name: string,
  { onDark, onLight, alt }: z.infer<typeof mark>,
  assets: BrandAssets,
): BrandMark {
  const read = (file: string): MarkPicture => {
    try {
      const bytes = fromBase64(assets.base64(file));
      const { width, height } = imageSize(bytes);
      return { bytes, ratio: width / height };
    } catch (error) {
      throw new InputError(
        `the file "${file}" of the mark "${name}" cannot be used: ${(error as Error).message}`,
      );
    }
  };
  const dark = read((onDark ?? onLight)!);
  return { onDark: dark, onLight: onDark && onLight ? read(onLight) : dark, alt };
}

const prepareAll = <Data, Ready>(
  items: Record<string, Data> | undefined,
  prepare: (data: Data, name: string) => Ready,
): Record<string, Ready> =>
  Object.fromEntries(Object.entries(items ?? {}).map(([name, data]) => [name, prepare(data, name)]));

function fontWarnings(fonts: Brand['fonts'], embedded: OfficeFont[]): string[] {
  const names = [...new Set([fonts.office, fonts.officeHeading])].filter((name) => name !== 'Arial');
  const files = (name: string) => embedded.filter(({ family }) => family === name);
  return [
    ...names
      .filter((name) => name !== fonts.family && name !== fonts.heading)
      .map((name) => `fonts.office: "${name}" is not measured, so text may leave its box in PowerPoint`),
    ...names
      .filter((name) => files(name).length < 2)
      .map(
        (name) =>
          `fonts.officeFiles: without the regular and bold files of "${name}", whoever does not have it installed sees another font in PowerPoint`,
      ),
    ...embedded
      .filter(forbidsEmbedding)
      .map(
        ({ family }) =>
          `fonts.officeFiles: the file of "${family}" says it may not be embedded, and PowerPoint ignores it. Ask the owner of the font for a version that may`,
      ),
  ];
}

/** Advance widths of the brand fonts, produced by measuring them in a browser. */
export interface MeasuredFonts {
  screen: FamilyMetrics;
  heading?: FamilyMetrics;
}

export const parseBrand = (input: unknown): BrandData => {
  const result = brandSchema.safeParse(input);
  if (!result.success) throw schemaError('invalid brand', result.error.issues);
  return result.data;
};

/**
 * Turns brand data into a brand the engine can draw with. It never touches the disk, so it also serves a brand that
 * came from a database or from a conversation.
 */
export function createBrand(
  input: unknown,
  assets: BrandAssets,
  measured?: MeasuredFonts,
  icons: unknown = {},
): Brand {
  const data = parseBrand(input);
  const { officeFiles = [], ...given } = data.fonts ?? {};
  const fonts: Brand['fonts'] = {
    family: 'Arial',
    mono: 'monospace',
    office: given.family ?? 'Arial',
    officeHeading: given.office ?? given.heading ?? given.family ?? 'Arial',
    officeMono: 'Courier New',
    files: [],
    web: false,
    ...given,
  };
  const officeFonts = readOfficeFonts(officeFiles, assets);
  const themes = createThemes(data.colors);
  const palettes = prepareAll(data.palettes, (value) => createPalette(value, data));
  const openings = prepareAll(data.openings, createOpening);
  checkOpeningPalettes(openings, { name: data.name, palettes });
  return {
    name: data.name,
    language: data.language ?? 'en',
    mode: data.mode ?? 'light',
    themes,
    sizes: {
      title: 38,
      body: 18,
      small: 16,
      cover: 72,
      section: 60,
      corner: 12,
      grow: [4, 2, 0],
      ...data.sizes,
    },
    fonts,
    officeFonts,
    logo: data.logo ? prepareLogo(data.logo, assets) : null,
    art: data.art ?? {},
    openings,
    marks: prepareAll(data.marks, (value, name) => prepareMark(name, value, assets)),
    palettes,
    guidelines: data.guidelines ?? [],
    metrics: { screen: measured?.screen ?? paddedArial(), heading: measured?.heading, fallback: ARIAL },
    icons: parseIcons(icons),
    assets,
    warnings: [
      ...contrastWarnings(themes),
      ...Object.entries(palettes).flatMap(([name, palette]) =>
        contrastWarnings(palette.themes).map((warning) => `palette ${name}, ${warning}`),
      ),
      ...openingWarnings(openings),
      ...fontWarnings(fonts, officeFonts),
    ],
  };
}

/**
 * The same brand with more openings and marks, which win over the ones of the same name. It is how the pages of one
 * deck take the color and the logo of a client while the rest stays in the brand. The assets read only the new files.
 */
export function extendBrand(brand: Brand, input: unknown, assets: BrandAssets): Brand {
  const result = additionsSchema.safeParse(input);
  if (!result.success) throw schemaError('invalid additions to the brand', result.error.issues);
  const openings = prepareAll(result.data.openings, createOpening);
  checkOpeningPalettes(openings, brand);
  const withFile = Object.entries(openings).find(([, { art }]) => art?.type === 'image');
  if (withFile)
    throw new InputError(`opening "${withFile[0]}": only the brand itself can have artwork in a file`);
  return {
    ...brand,
    openings: { ...brand.openings, ...openings },
    marks: {
      ...brand.marks,
      ...prepareAll(result.data.marks, (value, name) => prepareMark(name, value, assets)),
    },
    warnings: [...brand.warnings, ...openingWarnings(openings)],
  };
}

const readOfficeFonts = (files: readonly OfficeFontFile[], assets: BrandAssets): OfficeFont[] =>
  files.map((entry) => readOfficeFont(entry, fromBase64(assets.base64(entry.file))));

/**
 * The same brand with these font files, for who brings them only when making a file. PowerPoint embeds them, and an
 * artist without a browser writes the texts of an SVG with them.
 */
export function withOfficeFonts(
  brand: Brand,
  files: readonly OfficeFontFile[],
  assets: Pick<BrandAssets, 'base64'>,
): Brand {
  const officeFonts = readOfficeFonts(files, { ...brand.assets, ...assets });
  const old = fontWarnings(brand.fonts, brand.officeFonts);
  return {
    ...brand,
    officeFonts,
    warnings: [
      ...brand.warnings.filter((warning) => !old.includes(warning)),
      ...fontWarnings(brand.fonts, officeFonts),
    ],
  };
}

/** The brand used when nobody chose one. */
export const neutralBrand = (): Brand =>
  createBrand({ name: 'Neutral', colors: { accent: '#2f6df6' } }, { text: () => '', base64: () => '' });

/** Google Fonts address with the brand families, when the brand asks for web fonts. */
export function webFontsUrl({ fonts }: Brand): string | null {
  if (!fonts.web) return null;
  const families = [...new Set([fonts.family, fonts.heading].filter((name) => name !== undefined))];
  const query = families.map((name) => `${encodeURIComponent(name)}:400,500,600,700`).join('%7C');
  return `https://fonts.googleapis.com/css?family=${query}&subset=latin,latin-ext&display=swap`;
}
