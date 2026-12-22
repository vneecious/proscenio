/**
 * Turns a finished deck into a template. A look that every slide of a kind agrees on becomes the default, and a look
 * that only one slide has becomes a variant with its own name. The slides become the starting pages.
 */
import type { Deck, Slide } from '../deck/deck.js';
import { stripMarkup } from '../text/measure.js';
import { mergeStyles, parseTemplate, type Styles, type TemplateData } from './template.js';

export interface TemplateIdentity {
  id: string;
  name?: string;
}

export function templateFromDeck(deck: Deck, { id, name }: TemplateIdentity): TemplateData {
  const pages: Slide[] = structuredClone(deck.slides);
  const variants: TemplateData['variants'] = {};
  let styles: Styles = structuredClone(deck.styles ?? {});
  for (const group of Map.groupBy(pages, (slide) => slide.card).values()) {
    const looks = group.map((slide) => JSON.stringify(slide.style ?? {}));
    const isShared = looks.every((look) => look === looks[0]) && !isUsedElsewhere(group[0], pages);
    if (isShared && group[0].style) styles = mergeStyles(styles, group[0].style);
    for (const slide of isShared ? [] : group) {
      if (!slide.style) continue;
      const variant = `${slide.card}-${slide.id}`;
      variants[variant] = {
        card: slide.card,
        purpose: `Like the slide "${titleOf(slide)}"`,
        style: slide.style,
      };
      slide.card = variant;
    }
    for (const slide of group) delete slide.style;
  }
  const { template, palette } = deck;
  return parseTemplate({ id, name: name ?? id, extends: template, palette, styles, variants, pages });
}

/** True when another kind of slide uses a component this one restyles, and would change along with it. */
function isUsedElsewhere({ card, style = {} }: Slide, pages: Slide[]): boolean {
  const others = pages.filter((page) => page.card !== card);
  return Object.keys(style).some((id) =>
    others.some((page) => page.style?.[id] === undefined && JSON.stringify(page).includes(`"${id}"`)),
  );
}

const titleOf = (slide: Slide): string => {
  const title = slide.title ?? slide.statement;
  return typeof title === 'string' ? stripMarkup(title) : slide.id;
};
