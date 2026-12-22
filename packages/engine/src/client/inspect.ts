/** Runs in the still version: checks, with the real fonts, whether any text went out of its box. */
const overflows = (element: HTMLElement): boolean => {
  // Large letters with tight line height go a little over the box without breaking a line.
  const tolerance = Math.max(
    2,
    ...[...element.children].map((child) => parseFloat(getComputedStyle(child).fontSize) * 0.25),
  );
  return (
    element.scrollHeight > element.clientHeight + tolerance || element.scrollWidth > element.clientWidth + 2
  );
};

void document.fonts.ready.then(() => {
  const found = new Set<string>();
  const report = (element: HTMLElement) =>
    found.add(element.dataset.target ?? element.closest<HTMLElement>('section')?.dataset.id ?? '');
  for (const element of document.querySelectorAll<HTMLElement>('.text'))
    if (overflows(element)) report(element);
  for (const table of document.querySelectorAll<HTMLElement>('.table'))
    if (table.offsetHeight > parseFloat(table.style.height) + 3) report(table);
  document.body.dataset.result = JSON.stringify([...found]);
});
