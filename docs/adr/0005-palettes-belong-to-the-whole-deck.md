# 5. Palettes belong to the whole deck

**Status:** accepted, 2026-12-22

## Context

A brand may have more than one official set of colors. A cover in the colors of a campaign, followed by slides in the usual ones, looks like two decks.

## Decision

A brand lists its other colors in `palettes`, and each one goes through the same derivation and contrast check as the brand. One palette is chosen for the whole deck: by the deck, by the template, or by the opening on the first slide, in this order. The brand is swapped once, before measuring, and `checkDeck` returns the one it used, so that every format draws with it.

## Consequences

- Choosing a cover is enough, and `"palette": "default"` undoes it.
- Moving another cover to the first place may change the colors of the deck.
- Two palettes cannot be mixed in one deck.
- A brand without palettes draws exactly as before.
