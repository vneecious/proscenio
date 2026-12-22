/** The brand, the template and the deck that come with the repository, which also exercise what the neutral brand lacks. */
import { check, proveCard } from '@proscenio/engine';
import { existsSync, readFileSync } from 'node:fs';
import { deckFiles, loadTemplate, readJson } from '@proscenio/cli';
import { describe, expect, it } from 'vitest';

const FOLDER = 'examples';

describe('examples', () => {
  const template = loadTemplate('pirilume', FOLDER);

  it('has a launch deck ready to build', () => {
    const { errors, warnings } = check(readJson(`${FOLDER}/launch.json`), {
      template,
      files: deckFiles(FOLDER),
    });
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it.each(
    [...template.registry.components(), ...template.registry.slides()].map(
      (card) => [card.id, card] as const,
    ),
  )('fits "%s" in a brand with its own logo, fonts and sizes', (_, card) => {
    expect(proveCard(card, template).filter(({ required, problems }) => required && problems.length)).toEqual(
      [],
    );
  });

  it('has every slide in the README, with a picture. If not, run "npm run gallery"', () => {
    const readme = readFileSync('README.md', 'utf8');
    for (const { id, purpose } of template.registry.slides()) {
      expect(readme).toContain(`<code>${id}</code><br>${purpose}</td>`);
      expect(existsSync(`docs/slides/${id}.png`)).toBe(true);
    }
  });
});
