/** Lays out one slide: puts the composition of its card inside its frame and returns the scene. */
import type { Brand, BrandOpening, Theme } from '../brand/brand.js';
import type { Expression, FrameCard, SlideCard } from '../cards/card.js';
import { evaluate, type Scope } from '../cards/expression.js';
import { InputError, type Problem } from '../errors.js';
import { componentScope, firstThatFits, measure } from './interpreter.js';
import { fixedBlock, type Block, type LayoutContext, type Surface } from './context.js';
import { Pen } from './pen.js';
import { BACKGROUNDS, PAGE, type PageBackground, type Scene } from './scene.js';

/** Share of the free height left above the body when it is not at the top. A bit above the middle looks centered. */
const OPTICAL_CENTER = 0.32;

export interface SlideData {
  id: string;
  card: string;
  notes?: string;
  [prop: string]: unknown;
}

export type SlideEnvironment = Omit<
  LayoutContext,
  'pen' | 'problems' | 'surface' | 'available' | 'motion' | 'slideId'
>;

/** A page with every color of its own is drawn as an ordinary one. */
function surfaceOf(background: PageBackground, theme: Theme, brand: Brand): Surface {
  if (background === 'accent') return 'accentPage';
  if (background === 'plain') return 'page';
  const opening = openingOf(background, brand);
  return (opening ? opening.isComplete : theme.onCover) ? 'page' : 'cover';
}

/** The colors of the page: the ones of its opening, and the logo that is legible over its background. */
function themeOf(background: PageBackground, theme: Theme, brand: Brand): Theme {
  if (background === 'plain') return { ...theme, logo: theme.pageLogo };
  if (background === 'accent') return { ...theme, logo: theme.accentPageLogo };
  const opening = openingOf(background, brand);
  return { ...theme, ...(opening ? opening.theme : theme.onCover) };
}

function openingOf(background: PageBackground, { name, openings }: Brand): BrandOpening | undefined {
  if (BACKGROUNDS.some((known) => known === background)) return undefined;
  if (Object.hasOwn(openings, background)) return openings[background];
  throw new InputError(`the brand ${name} has no opening "${background}"`);
}

/**
 * Tries growing the text first, so that a sparse slide does not look tiny, and settles for the brand sizes. Returns
 * the scene even with problems, because the caller decides what to do with them.
 */
export function layoutSlide(
  data: SlideData,
  card: SlideCard,
  env: SlideEnvironment,
): { scene: Scene; problems: Problem[] } {
  let last: ReturnType<typeof attempt> | undefined;
  for (const extra of env.sizes.grow) {
    const { body, small } = env.sizes;
    last = attempt(data, card, { ...env, sizes: { ...env.sizes, body: body + extra, small: small + extra } });
    if (!last.problems.length) break;
  }
  return last!;
}

function attempt(
  data: SlideData,
  card: SlideCard,
  base: SlideEnvironment,
): { scene: Scene; problems: Problem[] } {
  const pen = new Pen(data.id, base.text);
  const problems: Problem[] = [];
  const props = Object.fromEntries(
    Object.keys(card.props).map((name) => [name, { value: data[name], path: name }]),
  );
  const scope = componentScope(props, base.optionsOf(card.id), base);
  const background = (evaluate(card.background, scope) as PageBackground | undefined) ?? 'plain';
  const env = { ...base, theme: themeOf(background, base.theme, base.brand) };
  const ctx: LayoutContext = {
    ...env,
    slideId: data.id,
    pen,
    problems,
    surface: surfaceOf(background, base.theme, base.brand),
    available: PAGE.height,
    motion: { order: 0 },
  };
  const frame = card.frame ? env.registry.findFrame(card.frame) : undefined;
  if (frame) drawInFrame(frame, card, scope, ctx);
  else drawFullPage(card, scope, ctx);
  const scene: Scene = {
    id: data.id,
    card: card.id,
    notes: data.notes,
    theme: env.theme,
    background,
    elements: pen.elements,
  };
  return { scene, problems: dedupe([...problems, ...pen.problems]) };
}

function drawFullPage(card: SlideCard, scope: Scope, ctx: LayoutContext): void {
  const body = measure(card.body, scope, ctx, PAGE.width);
  if (!body) return;
  if (body.height > PAGE.height) reportExcess(body.height - PAGE.height, ctx);
  body.draw(0, 0, PAGE.width, PAGE.height);
}

function drawInFrame(frame: FrameCard, card: SlideCard, scope: Scope, ctx: LayoutContext): void {
  const { header, footer } = frame;
  const region = (
    { card: id, props }: { card: string; props: string[] },
    width: number,
    quiet = false,
  ): Block => {
    const component: Expression = Object.fromEntries(
      props.filter((name) => name in scope).map((name) => [name, `$${name}`]),
    );
    const motion = quiet ? {} : ctx.motion;
    return (
      measure({ type: 'use', card: id, with: component }, scope, { ...ctx, motion }, width) ??
      fixedBlock(0, () => undefined)
    );
  };
  const top = region(header, header.w, true);
  top.draw(header.x, header.y, header.w, Math.max(top.height, header.h));

  const start = header.y + Math.max(top.height, header.h) + frame.body.gapAbove;
  const available = frame.body.bottom - start;
  const body = firstThatFits([(own) => measure(card.body, scope, own, header.w)], { ...ctx, available });
  if (body) {
    if (body.height > available + 1) return reportExcess(Math.ceil(body.height - available), ctx);
    const height = Math.min(available, body.maxHeight);
    const isTop = ctx.optionsOf(frame.id).position === 'top';
    body.draw(
      header.x,
      start + (isTop ? 0 : Math.round((available - height) * OPTICAL_CENTER)),
      header.w,
      height,
    );
  }
  region(footer, footer.w, true).draw(footer.x, footer.y, footer.w, footer.h);
}

function reportExcess(excess: number, ctx: LayoutContext): void {
  ctx.problems.push({
    target: ctx.slideId,
    message: `the content is ${Math.ceil(excess)} px taller than the slide. Cut text, remove one of the parts or split it into two slides`,
  });
}

function dedupe(problems: Problem[]): Problem[] {
  const seen = new Set<string>();
  return problems.filter(({ target, message }) => {
    const key = `${target}|${message}`;
    return !seen.has(key) && seen.add(key);
  });
}
