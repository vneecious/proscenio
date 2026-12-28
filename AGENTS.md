# Working on this repository

Read [docs/architecture.md](docs/architecture.md) and, before touching a card, [docs/cards.md](docs/cards.md).

## Rules

- **Everything in English**: code, comments, documentation, commit messages and card texts.
- **No company in the code.** Anything about a company is data in `brands/` or `templates/`. Never commit logos, fonts, pictures or content of a real company without its permission.
- **Cards carry no code, and the interpreter knows no card.** If you are about to write `if (card.id === …)`, the format is missing something.
- **The engine has no Node.js and no DOM.** What it needs from the machine goes in `Platform`. Only `packages/cli` touches files and Chrome, and only `packages/skia` has drawing libraries.
- **One layout, three outputs.** HTML, PDF and PowerPoint draw the same scene. Never compute a position in a renderer.
- **Never fix content silently.** When something does not fit, report where it is and what to change. Do not shrink, crop or drop it.
- **Everything from a deck is untrusted.** Escape it with `render/markup.ts`, and read files only through `DeckFiles` and `BrandAssets`.

## Before you finish

`npm run check` must pass. If a drawing changed, run `npm run test:visual` and look at the pictures before approving new ones. A new behavior needs a test, and a decision that is hard to reverse needs a record in `docs/adr`.
