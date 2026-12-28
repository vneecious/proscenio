# 7. An artist without a browser

**Status:** accepted, 2026-12-28

## Context

On a server, opening Chrome was almost all of the time and of the memory of an export. With one processor, the example deck took 3.9 seconds as PowerPoint and 1.9 as PDF, with a peak of about 560 MB, even with a single Chrome for the whole file.

## Decision

`@proscenio/skia` draws the scenes with [Skia](https://skia.org), the library that draws the pages inside Chrome, through `@napi-rs/canvas`. SVG becomes a picture with `@resvg/resvg-js`. The same deck takes about 0.2 seconds in each format, with less than 200 MB.

The engine asks an `Artist` for what it cannot write, and a browser is one of them. The CLI stays with Chrome: its bundle is one file with nothing to install, which a library with compiled code does not allow.

## Consequences

- A new kind of element, or a change in `slides.css`, has one more place to be drawn: `packages/skia/src/scene.ts`. `npm run test:visual` compares both artists with the same approved pictures.
- The artist breaks lines by itself. It follows what Chrome does with spaces, hyphens and dashes, but not the rules of languages without spaces, such as Japanese.
- An embed in HTML needs a browser, so this artist refuses it. In SVG it becomes a picture, also in the PDF, with the regular and bold files that the brand has for PowerPoint.
- Skia cannot say to a screen reader what each part of a PDF is. `tags.ts` writes it after the drawing, with `pdf-lib`.
- A brand that takes its fonts from Google Fonts by name does not work here. Its files have to be in the brand.
