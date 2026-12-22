# 4. Two ways out for what no card covers

**Status:** accepted, 2026-12-22

## Context

A catalog never covers everything, and running code sent by an AI is not acceptable.

## Decision

`canvas` takes shapes, text and arrows in free positions, limited to the colors and sizes of the brand. `embed` takes finished SVG or HTML and shows it isolated, without scripts or network. PowerPoint gets native shapes from the first and a picture from the second.

## Consequences

- There is always an answer, without leaving the engine.
- A canvas does not rearrange itself when the content changes.
- The engine cannot guarantee that an embed follows the brand.
