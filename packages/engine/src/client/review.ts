/**
 * Point at a part of a slide and ask for a change. On its own, it writes a request to paste into a conversation.
 * Inside an app, it tells the page around it: postMessage({ type: 'proscenio:requests', requests }).
 */
interface ChangeRequest {
  targets: string[];
  where: string;
  text: string;
}

const panel = document.createElement('div');
panel.id = 'review';
panel.innerHTML = `
  <header><button type="button" data-ref="toggle" aria-expanded="false">Point</button></header>
  <form data-ref="form" hidden>
    <div data-ref="selection" aria-live="polite"></div>
    <textarea data-ref="text" aria-label="What to change" placeholder="Example: make it shorter"></textarea>
    <div class="actions"><button type="submit">Add request</button><button type="button" class="quiet" data-ref="copy">Copy requests</button></div>
    <ul data-ref="list"></ul>
  </form>`;
document.body.append(panel);

const ref = <E extends HTMLElement>(name: string) => panel.querySelector<E>(`[data-ref="${name}"]`)!;
const toggle = ref<HTMLButtonElement>('toggle');
const form = ref<HTMLFormElement>('form');
const text = ref<HTMLTextAreaElement>('text');
const copy = ref<HTMLButtonElement>('copy');
const selected = new Set<HTMLElement>();
const requests: ChangeRequest[] = [];

const labels = () => [...selected].map((element) => element.dataset.label ?? '').join(' + ');
const showSelection = () => {
  ref('selection').textContent = selected.size
    ? labels()
    : 'Click a part of the slide. With nothing selected, the request is about the whole slide.';
};
function clearSelection(): void {
  for (const element of selected) element.classList.remove('selected');
  selected.clear();
  showSelection();
}

function addRequest(): boolean {
  const value = text.value.trim();
  if (!value) {
    text.focus();
    return false;
  }
  const slide = Reveal.getCurrentSlide();
  const targets = selected.size
    ? [...selected].map((element) => element.dataset.target ?? '')
    : [slide.dataset.id ?? ''];
  const where = selected.size ? labels() : (slide.getAttribute('aria-label') ?? '');
  requests.push({ targets, where, text: value });
  const item = document.createElement('li');
  item.textContent = `${where}: ${value}`;
  ref('list').append(item);
  if (parent !== window) parent.postMessage({ type: 'proscenio:requests', requests }, '*');
  text.value = '';
  clearSelection();
  return true;
}

toggle.addEventListener('click', () => {
  const isOn = document.body.classList.toggle('pointing');
  form.hidden = !isOn;
  toggle.setAttribute('aria-expanded', String(isOn));
  toggle.textContent = isOn ? 'Close' : 'Point';
  // Everything must be visible to be pointed at.
  if (isOn)
    for (const fragment of Reveal.getCurrentSlide().querySelectorAll('.fragment'))
      fragment.classList.add('visible');
  clearSelection();
});

document.querySelector('.slides')?.addEventListener(
  'click',
  (event) => {
    const element = (event.target as Element).closest<HTMLElement>('[data-target]');
    if (!element || !document.body.classList.contains('pointing')) return;
    event.preventDefault();
    if (element.classList.toggle('selected')) selected.add(element);
    else selected.delete(element);
    showSelection();
    text.focus();
  },
  true,
);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  addRequest();
});

copy.addEventListener('click', () => {
  if (!requests.length && !addRequest()) return;
  const lines = requests.map((r) => `- ${r.where} [${r.targets.join(', ')}]: ${r.text}`);
  const message = ['Changes to the deck (change only what is listed):', ...lines].join('\n');
  navigator.clipboard.writeText(message).then(
    () => {
      copy.textContent = 'Copied';
      setTimeout(() => (copy.textContent = 'Copy requests'), 1800);
    },
    () => {
      // Without permission to use the clipboard, leave the text ready to be copied by hand.
      text.value = message;
      text.select();
    },
  );
});

Reveal.on('slidechanged', clearSelection);
