# 6. A client on some pages, without a second brand

**Status:** accepted, 2026-12-24

## Context

An agency makes a deck for a client. The cover, the dividers and the last page take the color and the logo of the client, and the other pages stay in the brand of the agency, sometimes with a small logo of the client. The same template serves every client.

## Decision

A brand has `marks`: named pictures with a version for dark and one for light backgrounds, which a card places with the block `mark`. `extendBrand` returns the same brand with more `openings` and `marks`. Whoever calls the engine keeps the clients and extends the brand of the template with the one of each deck.

The cards only know names, such as the opening `client` and the mark `client-logo`.

## Consequences

- There is still one brand for each deck. Fonts, sizes and the colors of ordinary pages never change, so a text that fits for one client fits for all of them.
- The engine does not know what a client is, and a deck never carries its logo.
- A card that asks for a mark the brand does not have is an error that lists the ones that exist.
- Marks are PNG or JPG, so that PowerPoint gets the same file. The logo of the brand stays an SVG.
