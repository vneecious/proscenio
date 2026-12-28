/**
 * Shows markup somebody else wrote without trusting it. The markup never becomes part of the presentation:
 *
 * - SVG is loaded as a picture. Browsers do not run scripts, follow links or load anything from inside a picture;
 * - HTML goes in a frame with every permission off (`sandbox` without a value) and a policy that refuses all network access.
 *
 * `findUnsafeMarkup` runs before, and refuses what would not work anyway, so that whoever wrote it can fix it. It is
 * there for the message. The isolation above is what protects.
 */
import type { Brand, Theme } from '../brand/brand.js';
import { fontFaces } from './fonts.js';
import type { EmbedElement } from '../layout/scene.js';
import { toBase64Text } from './bytes.js';
import { attributes, css, px, round, tag } from './markup.js';

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

const REFUSED: readonly (readonly [RegExp, string])[] = [
  [/<\s*script|\son[a-z]+\s*=|javascript:/i, 'has a script, and scripts never run. Use CSS animation'],
  [
    /<\s*(iframe|object|embed|link|base|meta|form|input|button|video|audio)\b/i,
    'has an element that is not allowed. Use only text, shapes, pictures and styles',
  ],
  [/<!DOCTYPE|<!ENTITY/i, 'has a document type declaration. Remove it'],
  [
    /\s(?:xlink:)?(?:href|src|srcset|poster|action|data)\s*=\s*(?!["']?\s*(?:#|data:image\/))/i,
    'points at something outside it. Put pictures inside, as data: addresses',
  ],
  [
    /@import|url\(\s*(?!["']?\s*(?:#|data:))/i,
    'loads something in its styles. Put it inside, as a data: address',
  ],
];

/** The first thing wrong with the markup, or null. */
export function findUnsafeMarkup(markup: string, format: 'svg' | 'html'): string | null {
  for (const [pattern, message] of REFUSED) if (pattern.test(markup)) return message;
  if (format === 'svg' && !/^\s*<svg\b[^>]*\sviewBox=[^>]*>[^]*<\/svg>\s*$/.test(markup))
    return 'must be a single <svg> element with a viewBox';
  return null;
}

/** Colors and font of the brand, under the names the card documents. */
function variablesOf({ fonts }: Brand, theme: Theme): Record<string, string> {
  const { accent, onAccent, accentText, text, muted, box, border, neutral } = theme;
  return {
    '--accent': accent,
    '--on-accent': onAccent,
    '--accent-text': accentText,
    '--text': text,
    '--muted': muted,
    '--box': box,
    '--border': border,
    '--neutral': neutral,
    '--background': theme.background[1],
    '--font': `"${fonts.family}",Arial,sans-serif`,
  };
}

/** Without animation, an element is where its own style puts it. Cards say that this must be its final state. */
const STILL = '*,*::before,*::after{animation:none!important;transition:none!important}';

function styleSheet(e: EmbedElement, brand: Brand, theme: Theme, isStill: boolean): string {
  // The fonts are most of the weight, so they go only where there is text.
  const hasText = e.format === 'html' || e.markup.includes('<text');
  return `${hasText ? fontFaces(brand) : ''}:root{${css(variablesOf(brand, theme))}}${isStill ? STILL : ''}`;
}

const withNamespace = (markup: string) =>
  markup.includes('xmlns=') ? markup : markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');

/** The SVG of an embed with the values of the brand in the place of the variables, for who does not know CSS variables. */
export function standaloneSvg({ markup }: EmbedElement, brand: Brand, theme: Theme): string {
  const values = variablesOf(brand, theme);
  // Inside an attribute, the double quotes of the font would end it.
  const valueOf = (name: string) => values[name]?.replaceAll('"', "'");
  return withNamespace(markup.trim())
    .replace(/var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)/g, (all, name: string) => valueOf(name) ?? all)
    .replace(/^<svg\b[^>]*>/, (root) => `${root}<style>svg{font-family:${valueOf('--font')}}</style>`);
}

function svgPicture(e: EmbedElement, styles: string): string {
  const size = `width="${round(e.w)}" height="${round(e.h)}"`;
  const svg = withNamespace(e.markup)
    .trim()
    // Without a size of its own, a picture takes the one browsers assume.
    .replace(
      /^<svg\b[^>]*>/,
      (root) =>
        `${root.replace(/\s(?:width|height)=("[^"]*"|'[^']*')/g, '').replace('<svg', `<svg ${size}`)}<style>${styles}svg{font-family:var(--font)}</style>`,
    );
  return `<img${attributes({ alt: e.alt, src: `data:image/svg+xml;base64,${toBase64Text(svg)}`, style: 'display:block;width:100%;height:100%' })}>`;
}

function htmlFrame(e: EmbedElement, styles: string): string {
  const base =
    'html,body{margin:0;overflow:hidden;background:transparent}body{font-family:var(--font);color:var(--text)}';
  const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>${styles}${base}</style></head><body>${e.markup}</body></html>`;
  const style = css({
    width: px(e.designWidth),
    height: px(e.designHeight),
    border: 0,
    transform: `scale(${round(e.w / e.designWidth)})`,
    'transform-origin': '0 0',
    'pointer-events': 'none',
  });
  return tag('iframe', {
    // Without a value, every permission is off.
    sandbox: true,
    tabindex: -1,
    title: e.alt,
    srcdoc: page,
    style,
  });
}

export function embedHtml(e: EmbedElement, brand: Brand, theme: Theme, isStill: boolean): string {
  const styles = styleSheet(e, brand, theme, isStill);
  return e.format === 'svg' ? svgPicture(e, styles) : htmlFrame(e, styles);
}

/** A page with only the embed, to be turned into a picture for PowerPoint. */
export const embedPage = (e: EmbedElement, brand: Brand, theme: Theme): string =>
  `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>*{margin:0}body{width:${px(e.w)};height:${px(e.h)};overflow:hidden}</style>${embedHtml(e, brand, theme, true)}`;
