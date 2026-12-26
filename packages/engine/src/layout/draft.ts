/** The mark of a deck nobody approved yet. It hangs from the top edge, above whatever the page has. */
import type { TextMeasurer } from '../text/measure.js';
import { labelsFor } from '../text/locale.js';
import { PAGE, type Scene, type TextElement } from './scene.js';

const SIZE = 16;
const HEIGHT = 30;
const SIDE_PAD = 18;

export function markAsDraft(scene: Scene, language: string, text: TextMeasurer): Scene {
  const label = labelsFor(language).draft;
  const { accent, onAccent } = scene.theme;
  const w = Math.ceil(text.width(label, SIZE, 600) / 0.9) + SIDE_PAD * 2;
  const mark: TextElement = {
    kind: 'text',
    role: 'draft',
    x: Math.round((PAGE.width - w) / 2),
    y: 0,
    w,
    h: HEIGHT,
    pad: [0, SIDE_PAD, 0, SIDE_PAD],
    valign: 'middle',
    fill: accent,
    // Keeps it visible on a page filled with the accent color.
    border: onAccent,
    borderWidth: 1,
    paragraphs: [{ text: label, size: SIZE, weight: 600, color: onAccent, lineHeight: 1.2, center: true }],
  };
  return { ...scene, elements: [...scene.elements, mark] };
}
