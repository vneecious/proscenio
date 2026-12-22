# 2. One layout for every output

**Status:** accepted, 2026-12-22

## Context

HTML, PDF and PowerPoint must be the same presentation, and PowerPoint must stay editable. Converting HTML to PowerPoint gives pictures or fragile text boxes, and letting each output lay itself out makes them drift apart.

## Decision

The engine lays out once, with its own text measurement, and produces a scene of positioned elements. Each output draws that scene with its native means: SVG and CSS in HTML, shapes, tables, charts and connectors in PowerPoint.

## Consequences

- Text that does not fit is found before anything is drawn, with an address.
- A new kind of element costs one renderer per output.
- PowerPoint uses the brand fonts, embedded in the file when the brand has them as TrueType. Not every version shows embedded fonts, so layout reserves the widest of the brand fonts and Arial, so the text fits in both cases.
