# Packs: a company on top of the engine

A pack is a package with the brands, the templates and the cards of a company. It depends on the engine and copies nothing from it, so the engine can be open while the pack stays private.

```text
acme-slides/
  package.json              depends on @proscenio/cli
  brands/acme/              brand.json, fonts, logo
  templates/acme/
    template.json           choices, limits, writing rules
    cards/*.json            cards only this company needs
  examples/                 real decks, used as tests
```

## Using a pack

Inside the pack, decks find its templates directly. Another project installs the pack and declares it in `proscenio.json`, at its root:

```json
{ "packs": ["@acme/slides"] }
```

A pack can also be a folder, such as `"./shared"`. The engine looks for a brand or a template in the folder of the deck, then in the packs declared there, then in the folder above. A template can extend one from a pack, which is how a team keeps its own choices on top of the ones of the company.

A tool that carries a pack, such as a plugin of an assistant, builds decks that are anywhere on the machine. It says where the pack is with `--pack`, which is looked at last:

```bash
proscenio build ~/reviews/deck.json --pack /path/of/the/pack
```

Such a tool can also carry the engine as one file, with nothing to install: `npm run bundle` writes `proscenio.mjs` and the licenses of what is inside it.

## Receiving changes of the engine

The pack asks for a version of the engine, and an update arrives as a pull request of the pack, not directly to the people who use it. The checks of the pack decide whether it goes in:

```bash
npx proscenio prove --template acme     # every card, with the brand of the company
npx proscenio build examples/first.json  # and every other deck
```

A tool such as Dependabot opens the pull request, and it can be merged by itself when the checks pass. What a version means for a pack:

| Version | What changes                                                            |
| ------- | ----------------------------------------------------------------------- |
| Patch   | Corrections. Decks keep their layout, except where it was wrong         |
| Minor   | New cards, options and fields. What exists keeps working                |
| Major   | Something a pack uses changed or left. The release notes say what to do |

The packages are not published yet. Until then, `npm pack` creates installable files, and `npm run test:package` proves that they work outside this repository.
