import { check, PAGE, type Scene } from '@proscenio/engine';
import { describe, expect, it } from 'vitest';
import { deckOf, elementsOf, files, openPptx, sceneOf } from './helpers.js';

const messagesOf = (slide: Record<string, unknown>) =>
  check(deckOf(slide), { files })
    .errors.map(({ target, message }) => `${target} ${message}`)
    .join('\n');
const list = <T>(count: number, make: (i: number) => T): T[] =>
  Array.from({ length: count }, (_, i) => make(i));
const textsOf = (scene: Scene) =>
  elementsOf(scene, 'text').map((e) =>
    e.paragraphs.map(({ text }) => (typeof text === 'string' ? text : JSON.stringify(text))).join('|'),
  );
const at = (scene: Scene, target: string) =>
  elementsOf(scene, 'text').filter((e) => e.target === `slide-1/${target}`);

const goals = (count: number) => list(count, (i) => ({ label: `Goal ${i}`, actual: 30, target: 40 }));
const steps = (count: number) => list(count, (i) => ({ title: `Step ${i}`, text: 'What happens here' }));
const stages = (values: (number | undefined)[]) =>
  values.map((value, i) => ({ label: `Stage ${i}`, ...(value === undefined ? {} : { value }) }));
const quadrants = list(4, (i) => ({ title: `Quadrant ${i}` }));
const axes = { xAxis: { low: 'Easy', high: 'Hard' }, yAxis: { low: 'Small', high: 'Large' } };
const table = (columns: number, rows: number) => ({
  columns: list(columns, (i) => `Column ${i}`),
  rows: list(rows, (i) => ({ label: `Row ${i}`, cells: list(columns, () => ({ rating: 'partial' })) })),
});
const slide = (card: string, content: Record<string, unknown>) => ({ card, title: 'Title', ...content });

describe('foundation slides', () => {
  it.each([
    ['one goal', slide('goals', { progress: { goals: goals(1) } })],
    ['six goals', slide('goals', { progress: { goals: goals(6) } })],
    ['six rings', slide('goals', { progress: { goals: goals(6), style: { shape: 'ring' } } })],
    ['three steps', slide('loop', { cycle: { steps: steps(3) } })],
    ['six steps', slide('loop', { cycle: { steps: steps(6), center: 'Every month' } })],
    ['seven stages', slide('conversion', { funnel: { stages: stages(list(7, (i) => 700 - i * 100)) } })],
    ['stages without values', slide('conversion', { funnel: { stages: stages(list(3, () => undefined)) } })],
    ['a small table of ratings', slide('evaluation', { ratings: table(1, 1) })],
    ['a large table of ratings', slide('evaluation', { ratings: table(6, 9) })],
    [
      'one phone',
      slide('device-mockup', { devices: { screens: [{ device: 'phone', file: 'a.png', alt: 'A' }] } }),
    ],
    [
      'two phones',
      slide('device-mockup', {
        devices: { screens: list(2, () => ({ device: 'phone', file: 'a.png', alt: 'A' })) },
      }),
    ],
  ])('draws %s inside the page', (_, content) => {
    for (const { x, y, w, h } of sceneOf(content).elements.filter((e) => 'x' in e) as {
      x: number;
      y: number;
      w: number;
      h: number;
    }[]) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(-0.01);
      expect(x + w).toBeLessThanOrEqual(PAGE.width + 0.01);
      expect(y + h).toBeLessThanOrEqual(PAGE.height + 0.01);
    }
  });

  it('keeps icons, marks and QR codes as shapes in PowerPoint', async () => {
    const people = {
      items: [{ name: 'Ana Example', link: 'https://example.com' }],
      style: { arrangement: 'cards' },
    };
    const part = await openPptx(deckOf(slide('team', { people })));
    const xml = await part('ppt/slides/slide1.xml');
    expect(xml).toContain('custGeom');
    expect(xml).toContain('AE');
  });
});

describe('figures are computed', () => {
  it('shows the share of a goal, even above the target', () => {
    const progress = { goals: [{ label: 'Stores', actual: 12, target: 10 }] };
    expect(textsOf(sceneOf(slide('goals', { progress })))).toContain('120%');
  });
  it('shows the rate between the stages of a funnel', () => {
    const scene = sceneOf(slide('conversion', { funnel: { stages: stages([200, 100, 25]) } }));
    expect(textsOf(scene).join()).toMatch(/50%.*25%/);
  });
});

describe('data that cannot be drawn is reported', () => {
  const calendar = (changes: Record<string, unknown>) =>
    slide('month-plan', {
      calendar: { month: '2027-02', entries: [{ date: '2027-02-10', title: 'Fair' }], ...changes },
    });
  const track = { name: 'Site', start: 1, end: 2 };
  const roadmap = (changes: Record<string, unknown>) =>
    slide('roadmap', { schedule: { periods: ['A', 'B', 'C'], tracks: [track], ...changes } });

  it.each([
    [
      'a goal of zero',
      slide('goals', { progress: { goals: [{ label: 'A', actual: 1, target: 0 }] } }),
      /above zero/,
    ],
    [
      'a funnel that grows',
      slide('conversion', { funnel: { stages: stages([1, 2, 1]) } }),
      /stages\.1\.value.*larger/,
    ],
    [
      'a funnel with missing values',
      slide('conversion', { funnel: { stages: stages([3, undefined, 1]) } }),
      /every stage/,
    ],
    [
      'a row with too few ratings',
      slide('evaluation', { ratings: { ...table(3, 1), columns: ['A', 'B'] } }),
      /3 cells and the table has 2 columns/,
    ],
    ['a month that does not exist', calendar({ month: '2027-13' }), /year and a month/],
    [
      'a day that does not exist',
      calendar({ entries: [{ date: '2027-02-30', title: 'A' }] }),
      /entries\.0\.date/,
    ],
    ['an entry of another week', calendar({ week: 1 }), /not in the week shown/],
    [
      'an unknown category',
      calendar({ entries: [{ date: '2027-02-10', title: 'A', category: 'X' }] }),
      /"X" is not in/,
    ],
    [
      'a day with too many entries',
      calendar({ entries: list(12, () => ({ date: '2027-02-10', title: 'Fair' })) }),
      /taller than the slide/,
    ],
    [
      'points without axes',
      slide('quadrants', { matrix: { quadrants, points: [{ label: 'A', x: 0, y: 0 }] } }),
      /need xAxis/,
    ],
    [
      'points on top of each other',
      slide('quadrants', {
        matrix: { quadrants, ...axes, points: list(9, (i) => ({ label: `Idea ${i}`, x: 0.5, y: 0.5 })) },
      }),
      /no room for its label/,
    ],
    [
      'a milestone after the end',
      roadmap({ milestones: [{ label: 'Launch', period: 4 }] }),
      /within the 3 periods/,
    ],
    ['a today after the end', roadmap({ today: 4 }), /today.*within the 3 periods/],
  ])('%s', (_, content, message) => {
    expect(messagesOf(content)).toMatch(message);
  });
});

describe('schedule as a status report', () => {
  const schedule = {
    periods: ['Jan', 'Feb', 'Mar', 'Apr'],
    today: 2.5,
    phases: [{ name: 'Build', start: 1, end: 4 }],
    milestones: [{ label: 'On the air', period: 4 }],
    tracks: [{ name: 'Site', start: 1, end: 4, progress: 50, status: 'at-risk' }],
  };
  const scene = sceneOf(slide('roadmap', { schedule }));

  it('writes progress and status, so that nobody depends on a color', () => {
    expect(textsOf(scene)).toEqual(expect.arrayContaining(['50%', 'At risk', 'Today', 'Build']));
  });
  it('puts the label of the last milestone before its mark when there is no room after it', () => {
    const [label] = at(scene, 'schedule.milestones.0');
    const chartEnd = at(scene, 'schedule.phases.0')[0];
    expect(label.x + label.w).toBeLessThan(chartEnd.x + chartEnd.w);
  });
});

describe('source of the data', () => {
  const footerOf = (source?: string) =>
    textsOf(sceneOf(slide('goals', { progress: { goals: goals(2) }, ...(source ? { source } : {}) }))).filter(
      (t) => t.includes('Source'),
    );
  it('is in the footer only when the slide has one', () => {
    expect(footerOf('Internal survey, March')).toEqual(['Source: Internal survey, March']);
    expect(footerOf()).toEqual([]);
  });
});
