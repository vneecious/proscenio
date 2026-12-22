/** The brand, the template and the deck that come with the repository, which also exercise what the neutral brand lacks. */
import { check, proveCard } from '@proscenio/engine';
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
});
