# Proscenio

A presentation engine for any brand. An AI, or a person, says **what** goes on each slide. The engine decides **where and how**, and delivers the same deck as:

| Output         | What it is                                                                |
| -------------- | ------------------------------------------------------------------------- |
| **HTML**       | The main version: animated with reveal.js, with charts that open in place |
| **PDF**        | The same slides, still                                                    |
| **PowerPoint** | Native, editable text, tables, charts and connectors                      |

The engine never calls an AI. It receives data, checks it, explains what is wrong and draws. That is why the same engine can serve an app, an MCP server or a Claude plugin.

## The four ideas

| Idea         | What it is                                                                                     | Where                   |
| ------------ | ---------------------------------------------------------------------------------------------- | ----------------------- |
| **Brand**    | Colors, fonts, logo, sizes and guidelines. The minimum is a name and one color                 | `brands/<id>`           |
| **Card**     | One kind of slide, or one component of a slide, described in a file without code               | `packages/engine/cards` |
| **Template** | A brand plus choices: how each card looks, limits, cards of its own. It can extend another one | `templates/<id>`        |
| **Deck**     | The slides somebody wants, as data                                                             | anywhere                |

No company is known to the code. Everything about a company is data in a brand or a template.

## Getting started

Needs Node.js 22 or newer, and Chrome, Chromium or Edge for PDF and PowerPoint.

```bash
npm install
npm run build
npm run slides -- build examples/launch.json   # writes examples/out
npm run slides -- cards                        # what can be used, and when
npm run slides                                 # every command
```

## Development

```bash
npm run check         # build, types, lint and unit tests: what CI runs
npm run test:visual   # compares the drawings with the approved pictures
npm run test:package  # installs the packages in an empty project and builds a deck
npm run slides -- prove   # tests every card with little, typical and a lot of content
```

## Documentation

- [Architecture](docs/architecture.md): how the parts fit together
- [Cards](docs/cards.md): the format, and how to write one
- [Creating a brand](docs/brands.md): instructions for an AI
- [Packs](docs/packs.md): a company on top of the engine, in its own repository
- [From a PowerPoint file to cards](docs/cards-from-powerpoint.md): instructions for an AI
- [Decisions](docs/adr): why it is the way it is
- [AGENTS.md](AGENTS.md): rules for AIs that work on this code

## License

[Apache 2.0](LICENSE). Two things inside have licenses of their own: the icons, from [Lucide](packages/engine/licenses/lucide.txt), and the fonts of the example brand, [Fredoka](brands/pirilume/fonts/LICENSE-Fredoka) and [Nunito](brands/pirilume/fonts/LICENSE-Nunito). Brands and templates kept outside this repository are not covered by its license.
