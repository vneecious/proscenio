/** Runs inside the presentation: starts reveal.js, counts numbers up and opens the details of charts. */
const COUNT_DURATION = 1100;
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
const all = <E extends Element = HTMLElement>(selector: string, root: ParentNode = document) => [
  ...root.querySelectorAll<E>(selector),
];

for (const element of all('[data-order]')) element.style.setProperty('--order', element.dataset.order ?? '0');

/** Reads "1.234" and "1,5" the way they are written in the language of the page. */
function parseLocalNumber(text: string): { value: number; decimals: number } {
  const separator = new Intl.NumberFormat(document.documentElement.lang).format(1.5).charAt(1);
  const [whole, fraction = ''] = text.split(separator);
  return { value: Number(`${whole.replace(/\D/g, '')}.${fraction}`), decimals: fraction.length };
}

function countUp(slide: HTMLElement): void {
  if (reducedMotion) return;
  for (const element of all('[data-count]', slide)) {
    const finalText = (element.dataset.final ??= element.textContent ?? '');
    const digits = /\d+(?:[.,]\d+)*/.exec(finalText)?.[0];
    if (!digits) continue;
    const { value, decimals } = parseLocalNumber(digits);
    const start = performance.now();
    const format = new Intl.NumberFormat(document.documentElement.lang, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_DURATION);
      const eased = 1 - (1 - progress) ** 3;
      element.textContent =
        progress === 1 ? finalText : finalText.replace(digits, format.format(value * eased));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

/** Shows one level of a chart: the main one, or the details of a label. */
function openLevel(trigger: Element): void {
  const chart = trigger.closest('.chart');
  const name = trigger.getAttribute('data-open');
  if (!chart || !name) return;
  const previous = chart.querySelector<HTMLElement>('.level:not([hidden])')?.dataset.level;
  for (const level of all('.level', chart)) level.hidden = level.dataset.level !== name;
  // Focus follows the change, so that the keyboard can go in and out.
  const next =
    name === 'main'
      ? chart.querySelector<HTMLElement>(`[data-open="${previous}"]`)
      : chart.querySelector<HTMLElement>('.level:not([hidden]) .back');
  next?.focus({ preventScroll: true });
}

document.addEventListener('click', (event) => {
  const trigger = (event.target as Element).closest('[data-open]');
  if (trigger && !document.body.classList.contains('pointing')) openLevel(trigger);
});
document.addEventListener(
  'keydown',
  (event) => {
    const trigger = (event.target as Element).closest('[data-open]');
    if (!trigger || (event.key !== 'Enter' && event.key !== ' ')) return;
    // Space would otherwise move to the next slide.
    event.preventDefault();
    event.stopPropagation();
    openLevel(trigger);
  },
  true,
);

const indexInAddress = () =>
  all('.slides>section').findIndex((slide) => slide.dataset.id === location.hash.slice(1));

void Reveal.initialize({
  width: 1280,
  height: 720,
  margin: 0,
  center: false,
  hash: false,
  transition: 'fade',
  transitionSpeed: 'fast',
  controlsTutorial: false,
  plugins: window.RevealNotes ? [window.RevealNotes] : [],
}).then(() => {
  const start = indexInAddress();
  if (start > 0) Reveal.slide(start);
  countUp(Reveal.getCurrentSlide());
  Reveal.on('slidechanged', ({ currentSlide }) => {
    countUp(currentSlide);
    try {
      history.replaceState(null, '', `#${currentSlide.dataset.id}`);
    } catch {
      // Inside a sandboxed frame there is no address to change.
    }
  });
  addEventListener('hashchange', () => {
    const index = indexInAddress();
    if (index >= 0) Reveal.slide(index);
  });
});
