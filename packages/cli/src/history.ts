/** Previous versions of a deck, kept next to it in .versions, so that any edit can be undone. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export class History {
  private readonly folder: string;

  constructor(private readonly deckPath: string) {
    this.folder = join(dirname(deckPath), '.versions', basename(deckPath, '.json'));
  }

  /** Keeps the deck as it is now. Call it before writing a change. */
  save(): void {
    mkdirSync(this.folder, { recursive: true });
    copyFileSync(this.deckPath, this.pathOf((this.versions().at(-1) ?? 0) + 1));
  }

  /** Goes back to the last version kept. Returns false when there is none. */
  undo(): boolean {
    const last = this.versions().at(-1);
    if (last === undefined) return false;
    copyFileSync(this.pathOf(last), this.deckPath);
    rmSync(this.pathOf(last));
    return true;
  }

  private versions(): number[] {
    if (!existsSync(this.folder)) return [];
    return readdirSync(this.folder)
      .map((name) => parseInt(name, 10))
      .filter(Number.isInteger)
      .sort((a, b) => a - b);
  }
  private readonly pathOf = (version: number) => join(this.folder, `${version}.json`);
}
