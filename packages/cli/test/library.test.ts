import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deckFiles, History, loadTemplate } from '@proscenio/cli';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'proscenio-test-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});
const write = (path: string, data: unknown) => {
  mkdirSync(join(folder, path, '..'), { recursive: true });
  writeFileSync(join(folder, path), JSON.stringify(data));
};

describe('loadTemplate', () => {
  it('finds the brand and the base template from any folder inside the library', () => {
    write('brands/acme/brand.json', { name: 'Acme', colors: { accent: '#ff0000' } });
    write('templates/company/template.json', { id: 'company', name: 'Company', brand: 'acme' });
    write('templates/sales/template.json', { id: 'sales', name: 'Sales', extends: 'company' });
    write('decks/2027/deck.json', {});
    const template = loadTemplate('sales', join(folder, 'decks/2027'));
    expect(template.brand.name).toBe('Acme');
    expect(template.lineage).toEqual(['company@1.0.0', 'sales@1.0.0']);
  });

  it('finds templates, their cards and their brand in an installed pack', () => {
    const pack = 'node_modules/@acme/slides';
    write(`${pack}/package.json`, { name: '@acme/slides', version: '1.0.0' });
    write(`${pack}/brands/acme/brand.json`, { name: 'Acme', colors: { accent: '#ff0000' } });
    write(`${pack}/templates/acme/template.json`, { id: 'acme', name: 'Acme', brand: 'acme' });
    write(`${pack}/templates/acme/cards/motto.json`, {
      format: 1,
      kind: 'component',
      id: 'motto',
      version: '1.0.0',
      name: 'Motto',
      purpose: 'One short line.',
      props: { text: { type: 'text', max: 60, required: true } },
      outputs: { html: 'Text.', pdf: 'Text.', pptx: 'Editable text.' },
      body: { type: 'text', paragraphs: [{ text: '$text' }] },
      example: { text: 'Light for everyone' },
    });
    write('proscenio.json', { packs: ['@acme/slides'] });
    write('templates/team/template.json', { id: 'team', name: 'Team', extends: 'acme' });
    const template = loadTemplate('team', join(folder, 'decks/2027'));
    expect(template.brand.name).toBe('Acme');
    expect(template.registry.findComponent('motto')).toBeDefined();
  });

  it('uses a pack given by the caller only when the deck does not find the template by itself', () => {
    const template = (name: string) => ({ id: 'acme', name, brand: 'acme' });
    write('pack/brands/acme/brand.json', { name: 'Acme', colors: { accent: '#ff0000' } });
    write('pack/templates/acme/template.json', template('From the pack'));
    const [decks, pack] = [join(folder, 'decks'), join(folder, 'pack')];
    expect(() => loadTemplate('acme', decks)).toThrow(/was not found/);
    expect(() => loadTemplate('acme', decks, [join(folder, 'typo')])).toThrow(/or in .*typo/);
    expect(loadTemplate('acme', decks, [pack])).toMatchObject({
      name: 'From the pack',
      brand: { name: 'Acme' },
    });
    write('brands/acme/brand.json', { name: 'Closer', colors: { accent: '#ff0000' } });
    write('templates/acme/template.json', template('Closer'));
    expect(loadTemplate('acme', decks, [pack]).name).toBe('Closer');
  });

  it('says how to install a pack that is missing', () => {
    write('proscenio.json', { packs: ['@acme/slides'] });
    expect(() => loadTemplate('acme', folder)).toThrow(/npm install @acme\/slides/);
  });

  it('refuses ids that are paths', () => {
    expect(() => loadTemplate('../secret', folder)).toThrow(/not a valid id/);
  });
});

describe('deckFiles', () => {
  it('reads only inside the folder of the deck', () => {
    write('deck/picture.png', 'inside');
    write('secret.txt', 'outside');
    const files = deckFiles(join(folder, 'deck'));
    expect(files.read('picture.png').length).toBeGreaterThan(0);
    expect(() => files.read('../secret.txt')).toThrow(/outside/);
    expect(() => files.read('/etc/hostname')).toThrow(/outside/);
  });
});

describe('History', () => {
  it('undoes one change at a time', () => {
    const path = join(folder, 'deck.json');
    const history = new History(path);
    for (const version of ['1', '2', '3']) {
      if (version !== '1') history.save();
      writeFileSync(path, version);
    }
    expect([history.undo(), readFileSync(path, 'utf8')]).toEqual([true, '2']);
    expect([history.undo(), readFileSync(path, 'utf8')]).toEqual([true, '1']);
    expect(history.undo()).toBe(false);
  });
});
