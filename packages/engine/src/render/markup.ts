/** Helpers to write HTML and SVG safely. Everything that comes from a deck goes through `escape`. */
const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escape = (text: string): string => text.replace(/[&<>"']/g, (char) => ENTITIES[char]);
/** Rounds to hundredths, which is more than a screen can show and keeps files small. */
export const round = (n: number): number => Math.round(n * 100) / 100;

type Attributes = Record<string, string | number | boolean | undefined>;

/** Writes the attributes of a tag. Undefined and false are left out; true writes only the name. */
export const attributes = (values: Attributes): string =>
  Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== false && value !== '')
    .map(([name, value]) =>
      value === true
        ? ` ${name}`
        : ` ${name}="${typeof value === 'number' ? round(value) : escape(String(value))}"`,
    )
    .join('');

export const tag = (name: string, values: Attributes, content = ''): string =>
  `<${name}${attributes(values)}>${content}</${name}>`;
export const css = (values: Record<string, string | number | undefined | false>): string =>
  Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== false)
    .map(([name, value]) => `${name}:${typeof value === 'number' ? round(value) : value}`)
    .join(';');
export const px = (n: number): string => `${round(n)}px`;
