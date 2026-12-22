import { build, check } from '@proscenio/engine';
import { describe, expect, it } from 'vitest';
import { decode, deckOf, elementsOf, fakePlatform, openPptx, sceneOf } from './helpers.js';

const slideWith = (block: Record<string, unknown>) => ({
  card: 'composition',
  title: 'Free',
  areas: [{ blocks: [block] }],
});
const box = (id: string, x: number, y: number, changes: Record<string, unknown> = {}) => ({
  id,
  kind: 'box',
  x,
  y,
  w: 200,
  h: 80,
  title: id,
  ...changes,
});
const canvas = (...elements: unknown[]) => slideWith({ card: 'canvas', height: 300, elements });
const embed = (markup: string, format = 'svg') =>
  slideWith({ card: 'embed', format, markup, alt: 'A drawing', width: 600, height: 240 });
const svg = (content: string) => `<svg viewBox="0 0 600 240">${content}</svg>`;
const messagesOf = (slide: Record<string, unknown>) =>
  check(deckOf(slide))
    .errors.map(({ message }) => message)
    .join('\n');

describe('canvas', () => {
  it('takes colors only by their name in the brand', () => {
    expect(messagesOf(canvas(box('a', 0, 0, { fill: '#ff00ff' })))).toMatch(/accent/);
    expect(messagesOf(canvas(box('a', 0, 0, { fill: 'accent' })))).toBe('');
  });

  it('connects the sides that face each other', () => {
    const sidesOf = (other: Record<string, unknown>) =>
      elementsOf(
        sceneOf(canvas(box('a', 400, 100), other, { kind: 'arrow', from: 'a', to: 'b' })),
        'connection',
      )[0].sides;
    expect(sidesOf(box('b', 800, 100))).toEqual({ from: 'right', to: 'left' });
    expect(sidesOf(box('b', 0, 100))).toEqual({ from: 'left', to: 'right' });
    expect(sidesOf(box('b', 400, 210))).toEqual({ from: 'bottom', to: 'top' });
    expect(sidesOf(box('b', 400, 0))).toEqual({ from: 'top', to: 'bottom' });
  });

  it('keeps the connector glued in PowerPoint, on the right site of each shape', async () => {
    const slide = canvas(box('a', 0, 100), box('b', 400, 100, { kind: 'ellipse' }), {
      kind: 'arrow',
      from: 'a',
      to: 'b',
    });
    const xml = await (await openPptx(deckOf(slide)))('ppt/slides/slide1.xml');
    expect(xml).toMatch(/<a:stCxn id="\d+" idx="3"\/><a:endCxn id="\d+" idx="2"\/>/);
  });

  it.each([
    ['an element outside the area', box('a', 1100, 0), /goes out of the drawing area/],
    ['a box without a size', { kind: 'box', x: 0, y: 0 }, /needs x, y, w and h/],
    ['an arrow to nowhere', { kind: 'arrow', from: 'a', to: 'b' }, /points at "a"/],
    ['a text larger than its box', box('a', 0, 0, { h: 20, text: 'word '.repeat(40) }), /does not fit/],
  ])('says what is wrong with %s', (_, element, message) => {
    expect(messagesOf(canvas(element))).toMatch(message);
  });
});

describe('embed', () => {
  it.each([
    ['a script', svg('<script>alert(1)</script>')],
    ['an event handler', svg('<circle r="5" onload="alert(1)"/>')],
    ['a javascript address', svg('<a href="javascript:alert(1)"><text>x</text></a>')],
    ['a picture from the network', svg('<image href="https://example.com/a.png"/>')],
    ['a namespaced address', svg('<use xlink:href="http://example.com/a.svg#b"/>')],
    ['a style from the network', svg('<style>@import "//example.com/a.css";</style>')],
    ['a background from the network', svg('<rect style="fill:url(https://example.com/a.svg#b)"/>')],
    ['a file of the machine', svg('<image href="file:///etc/passwd"/>')],
    ['a page inside', svg('<foreignObject><iframe src="data:text/html,x"></iframe></foreignObject>')],
    ['an entity', `<!DOCTYPE svg [<!ENTITY x "y">]>${svg('')}`],
    ['no viewBox', '<svg width="10"></svg>'],
  ])('refuses %s', (_, markup) => {
    expect(messagesOf(embed(markup))).not.toBe('');
  });

  it('accepts references inside the drawing and pictures inside the markup', () => {
    expect(
      messagesOf(embed(svg('<defs><path id="p" d="M0 0"/></defs><use href="#p"/><rect fill="url(#g)"/>'))),
    ).toBe('');
    expect(messagesOf(embed('<img src="data:image/png;base64,AAAA" alt="">', 'html'))).toBe('');
  });

  const small = /smallest text ends at/;
  const wide = (content: string) => `<svg viewBox="0 0 2400 960">${content}</svg>`;
  it.each([
    ['an attribute', wide('<text font-size="30">x</text><text font-size="80">y</text>')],
    ['a style', wide('<style>.a{font-size:30px}</style><text class="a">x</text>')],
    ['a shorthand', wide('<text style="font:600 30px Arial">x</text>')],
  ])('refuses text that ends too small, from %s', (_, markup) => {
    expect(messagesOf(embed(markup))).toMatch(/smallest text ends at 7\.5/);
  });

  it('refuses HTML by the area it gets, not by the size it was designed for', () => {
    const block = { card: 'embed', format: 'html', alt: 'A', width: 1100, height: 200 };
    const markup = '<p style="font-size:14px">x</p>';
    const beside = (width: number) => ({
      card: 'composition',
      title: 'Free',
      areas: [{ width, blocks: [{ ...block, markup }] }, { blocks: [{ card: 'note', text: 'Beside' }] }],
    });
    expect(messagesOf(slideWith({ ...block, markup }))).toBe('');
    expect(messagesOf(beside(1))).toMatch(small);
  });

  it.each([
    ['legible text', wide('<text font-size="60">x</text>')],
    ['no size declared', wide('<text>x</text>')],
    [
      'a drawing that scales its own parts',
      wide('<g transform="scale(4)"><text font-size="20">x</text></g>'),
    ],
  ])('accepts %s', (_, markup) => {
    expect(messagesOf(embed(markup))).toBe('');
  });

  it('never puts the markup in the page itself', async () => {
    const htmlOf = async (slide: Record<string, unknown>) =>
      decode((await build(deckOf(slide), fakePlatform, { formats: ['html'] })).outputs.html);
    const picture = await htmlOf(embed(svg('<circle class="mark" r="5"/>')));
    expect(picture).not.toContain('<circle class="mark"');
    expect(picture).toContain('src="data:image/svg+xml;base64,');
    const frame = await htmlOf(embed('<p class="mark">Hi</p>', 'html'));
    expect(frame).not.toContain('<p class="mark"');
    // A boolean, so that a failure does not print the whole page.
    expect(/<iframe sandbox [^>]*srcdoc="[^"]*default-src &#39;none&#39;/.test(frame)).toBe(true);
  });
});
