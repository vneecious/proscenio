# Architecture

The engine turns data into a presentation. It never calls an AI, never runs code that comes from a deck or a card, and knows no company.

```mermaid
flowchart LR
  brand[Brand] --> template[Template]
  cards[Cards] --> template
  template --> check
  deck[Deck] --> check[Check]
  check -->|errors with an address| caller[App, MCP server or person]
  check --> layout[Layout]
  layout --> scene[Scene]
  scene --> html[HTML]
  scene --> pptx[PowerPoint]
  html -->|printed by Chrome| pdf[PDF]
  scene -->|drawn by Skia, without a browser| pdf
```

## From a deck to a file

1. **Check.** The deck is compared with the cards it uses: unknown cards, missing fields, texts over their limit, limits of the template. Every problem carries the address of what caused it, such as `approval/flow.steps.2.title`, and says what to change.
2. **Layout.** The interpreter walks the body of each card, measures text with the real widths of the brand fonts and finds a place for everything. If the content does not fit, that is an error, not a smaller font.
3. **Scene.** The result is a flat list of elements with positions on a 1280 x 720 page: text, lines, connections, tables, charts, pictures. This is the border between deciding and drawing.
4. **Render.** Each output draws the same scene. None of them computes a position.

## Packages

| Package             | What it does                                       | What it may use                          |
| ------------------- | -------------------------------------------------- | ---------------------------------------- |
| `@proscenio/engine` | Everything above                                   | No files, no network, no Node.js, no DOM |
| `@proscenio/cli`    | Reads and writes files, runs Chrome, keeps history | Node.js and the browser of the machine   |
| `@proscenio/skia`   | Draws the PDF and the pictures without a browser   | Node.js and its drawing libraries        |

An app or an MCP server is one more package on the same level as the CLI.

## Artists

The engine writes HTML and most of PowerPoint by itself. The PDF, the pictures inside a PowerPoint file and the check of the texts with the real fonts come from an `Artist`, which `build` receives. There are two:

- **A browser.** The CLI opens Chrome, and the engine gives it the HTML. It draws everything, and the CLI fits in one file with nothing to install.
- **Skia**, in `@proscenio/skia`. It draws the scenes directly, in a fraction of the time and of the memory, which is what a server needs. It does not draw embeds in HTML, and `build` refuses them with an address. See [7](adr/0007-artist-without-a-browser.md).

## Inside the engine

| Folder     | Responsibility                                                               |
| ---------- | ---------------------------------------------------------------------------- |
| `brand`    | Reads a brand and works out what it did not say, such as legible text colors |
| `cards`    | The format of a card, the registry, the proof and the description for AIs    |
| `template` | Styles, variants, limits and inheritance                                     |
| `deck`     | Checks a deck, resolves addresses and applies edits                          |
| `layout`   | The interpreter of cards and the scene                                       |
| `blocks`   | Calculations a card can pick, such as the position of the boxes of a tree    |
| `text`     | Measures and breaks text                                                     |
| `render`   | HTML and PowerPoint                                                          |
| `client`   | The code that runs inside the HTML: steps, charts that open, pointing        |

## What each output keeps

|                    | HTML                          | PDF              | PowerPoint                                       |
| ------------------ | ----------------------------- | ---------------- | ------------------------------------------------ |
| Text               | Brand font                    | Brand font       | Editable, in the brand font, which can go inside |
| Tables, charts     | Drawn, animated               | Drawn, still     | Native, with their data                          |
| Arrows             | Draw themselves               | Still            | Connectors that follow the boxes                 |
| Steps, details     | One click at a time           | Everything shown | Everything shown, only the main level            |
| Embedded SVG, HTML | Isolated, may animate         | Still            | A picture                                        |
| Speaker notes      | Only in the presenter version | Left out         | In the notes of each slide                       |

The HTML for the audience never carries the notes, because people send it to others. A deck with notes also gets `<name>-presenter.html`: press S to open a window with the notes, the next slide and a timer.

## Edits

A person points at something and asks for a change. Whoever talks to the person, usually an AI, answers with an edit: the addresses pointed at and the changes. The engine refuses any change outside them, so the rest of the deck is locked by construction. A general request uses the target `*`.

## Draft and final

`"status": "draft"` in a deck puts a small mark on every page of every output, in the language of the deck. `"final"`, or no status, draws the same pages without it. Changing the status is the whole approval: nothing is written again and no AI is called. The schema given to an AI leaves the field out, because approving is up to a person.

## Security

Decks, cards, brands and templates are data written by somebody else, often by an AI.

- Nothing from them is executed. A card has expressions, not code.
- Text is escaped in one place, `render/markup.ts`.
- Files are read through `DeckFiles` and `BrandAssets`, which the CLI limits to the folder of the deck and of the brand.
- Embedded markup with scripts, handlers, links or outside addresses is refused. As a second barrier, SVG is shown as a picture and HTML inside a sandboxed frame whose policy blocks the network.

A brand may name a Google Fonts family instead of bringing files. Only then does the HTML load something from the network.

## Icons and QR codes

The `icon` block draws a fixed set from [Lucide](https://lucide.dev), stored as paths in `blocks/icon-paths.ts` under the licenses in `packages/engine/licenses/lucide.txt`. To add one, put its name in `packages/engine/scripts/icons.mjs`, run it and add the name to the `icon-list` card, which is what an AI reads. QR codes come from `qrcode-generator` (MIT). Both become ordinary path elements, so they stay editable in PowerPoint.
