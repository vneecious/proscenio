import { baseTemplate, check, createBrand, createTemplate, describeCards } from '@proscenio/engine';
import { svgToIcon } from '@proscenio/cli';
import { describe, expect, it } from 'vitest';

const svg = (content: string, viewBox = '0 0 16 16') => `<svg viewBox="${viewBox}">${content}</svg>`;

describe('svgToIcon', () => {
  it('keeps outlines as outlines and the rest as filled shapes', () => {
    const icon = svgToIcon(
      svg('<g fill="none" stroke="#000" stroke-width="2"><path d="M1 1h4v4"/></g><path d="M8 8L9 9L8 9z"/>'),
      'mixed',
    );
    expect(icon).toEqual({
      size: 16,
      shapes: [{ path: 'M1 1L5 1L5 5', stroke: 2 }, { path: 'M8 8L9 9L8 9Z' }],
    });
  });

  it('remembers when an overlap is a hole', () => {
    const hole = '<path fill-rule="evenodd" d="M0 0L9 0L9 9ZM2 1L8 1L8 7Z"/>';
    expect(svgToIcon(svg(hole), 'hole').shapes[0].evenOdd).toBe(true);
  });

  it('applies the transforms of groups, from the closest one out', () => {
    const icon = svgToIcon(
      svg('<g transform="translate(4 0)"><path transform="scale(2)" d="M1 1L2 2"/></g>'),
      'moved',
    );
    expect(icon.shapes[0].path).toBe('M6 2L8 4');
  });

  it('centers an icon that is not square', () => {
    expect(svgToIcon(svg('<path d="M0 0L20 10"/>', '0 0 20 10'), 'wide')).toEqual({
      size: 20,
      shapes: [{ path: 'M0 5L20 15' }],
    });
  });

  it('skips invisible frames and definitions', () => {
    const icon = svgToIcon(
      svg(
        '<title>x</title><defs><clipPath id="a"><rect/></clipPath></defs><rect width="16" height="16" fill="none"/><circle cx="8" cy="8" r="4"/>',
      ),
      'framed',
    );
    expect(icon.shapes).toHaveLength(1);
  });

  it('reads the style sheet that Illustrator exports', () => {
    const icon = svgToIcon(
      svg(
        '<defs><style>.a,.b{fill:none;}.b{stroke:#000;stroke-width:1.5px}</style></defs>' +
          '<rect class="a" width="16" height="16"/><path class="b" d="M1 1L2 2"/><path d="M3 3L4 4"/>',
      ),
      'exported',
    );
    expect(icon.shapes).toEqual([{ path: 'M1 1L2 2', stroke: 1.5 }, { path: 'M3 3L4 4' }]);
  });

  it('gives styles the precedence of CSS', () => {
    const rules = '<style>#x{fill:none} .a{fill:red} path{fill:blue;stroke:red}</style>';
    const shapesOf = (attributes: string) =>
      svgToIcon(svg(`${rules}<path ${attributes} d="M0 0L1 1"/><circle r="1"/>`), 'styled').shapes.length;
    expect(shapesOf('id="x" class="a"')).toBe(2);
    expect(shapesOf('id="x" style="fill:red"')).toBe(3);
  });

  it.each([
    'opacity="0"',
    'style="opacity:0%"',
    'fill-opacity="0"',
    'display="none"',
    'visibility="hidden"',
    'fill="transparent"',
  ])('leaves out a shape with %s, alone or in a group', (invisible) => {
    const frame = '<rect width="16" height="16"/>';
    const mark = '<path d="M1 1L2 2"/>';
    const alone = svg(`<rect ${invisible} width="16" height="16"/>${mark}`);
    expect(svgToIcon(alone, 'alone').shapes).toEqual([{ path: 'M1 1L2 2' }]);
    expect(svgToIcon(svg(`<g ${invisible}>${frame}</g>${mark}`), 'group').shapes).toHaveLength(1);
  });

  it.each([
    ['a script', svg('<script>alert(1)</script>'), /<script>/],
    ['a picture', svg('<image href="https://example.com/a.png"/>'), /<image>/],
    ['text', svg('<text>A</text>'), /outlines/],
    ['a see-through shape', svg('<path opacity=".4" d="M0 0L1 1"/>'), /see-through/],
    ['a complex style', svg('<style>g > path{fill:none}</style><path d="M0 0L1 1"/>'), /only a tag/],
    ['no viewBox', '<svg><path d="M0 0L1 1"/></svg>', /viewBox/],
    ['nothing to draw', svg(''), /nothing to draw/],
  ])('refuses %s', (_, source, message) => {
    expect(() => svgToIcon(source, 'bad')).toThrow(message);
  });
});

describe('icons of a brand', () => {
  const star = { size: 16, shapes: [{ path: 'M0 0L16 0L8 16Z' }] };
  const assets = { text: () => '', base64: () => '' };
  const brand = createBrand({ name: 'Acme', colors: { accent: '#0a7d5a' } }, assets, undefined, {
    'acme-star': star,
    sun: star,
  });
  const template = createTemplate({ id: 'acme', name: 'Acme' }, baseTemplate(), brand);
  const deckWith = (icon: string) => ({
    title: 'Icons',
    slides: [
      {
        id: 'points',
        card: 'icon-points',
        title: 'Points',
        points: { items: [icon, 'sun', 'leaf'].map((name) => ({ icon: name, title: name })) },
      },
    ],
  });

  it('are offered next to the built-in ones, and win over them', () => {
    expect(describeCards(template.registry)).toContain('acme-star');
    expect(template.registry.icons.sun).toEqual(star);
    const { errors, scenes } = check(deckWith('acme-star'), { template });
    expect(errors).toEqual([]);
    const filled = scenes[0].elements.filter((e) => e.kind === 'path' && e.fill !== undefined);
    expect(filled).toHaveLength(2);
  });

  it('are named when a deck asks for one that does not exist', () => {
    const { errors } = check(deckWith('star-big'), { template });
    expect(errors[0].message).toMatch(/no icon "star-big".*acme-star/);
  });

  it('refuse anything that is not a simple path', () => {
    const icons = { bad: { size: 16, shapes: [{ path: 'M0 0"/><script>' }] } };
    expect(() =>
      createBrand({ name: 'Acme', colors: { accent: '#0a7d5a' } }, assets, undefined, icons),
    ).toThrow(/invalid icons/);
  });
});
