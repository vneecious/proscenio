# Cards

A card is a JSON file that describes one piece of a presentation. It carries no code and nothing about any company. There are three kinds:

| Kind          | What it is                                                         | Example          |
| ------------- | ------------------------------------------------------------------ | ---------------- |
| **component** | A reusable part, with its own data, options and rules              | `table`, `chart` |
| **slide**     | A composition that points at components                            | `process`        |
| **frame**     | Where header, body and footer go. The equivalent of a slide master | `content`        |

It works like web components: a slide does not know how a chart is drawn, and a chart does not know which slide it is on.

The formal definition is [`card.schema.json`](../packages/engine/cards/card.schema.json), generated from [`card.ts`](../packages/engine/src/cards/card.ts). Start every card with `"$schema": "../card.schema.json"` and the editor will check it as you type.

**Stability.** `format: 1` only grows. New optional keys may appear, and existing ones do not change meaning. Anything that breaks a card becomes `format: 2`.

## A complete component

```json
{
  "$schema": "../card.schema.json",
  "format": 1,
  "kind": "component",
  "id": "quote",
  "version": "1.0.0",
  "name": "Quote",
  "purpose": "Gives a customer a voice.",
  "avoid": "using it for your own slogan: use the slide statement.",
  "rules": ["Quote one idea. Cut the rest."],
  "props": {
    "text": { "type": "text", "max": 280, "required": true },
    "name": { "type": "text", "max": 60, "required": true },
    "role": { "type": "text", "max": 60 }
  },
  "options": {
    "size": {
      "type": "choice",
      "of": ["regular", "large"],
      "default": "regular",
      "about": "Size of the quote"
    }
  },
  "outputs": { "html": "Quote, then the name.", "pdf": "The same, still.", "pptx": "Editable text." },
  "body": {
    "type": "stack",
    "gap": 20,
    "children": [
      {
        "type": "text",
        "paragraphs": [
          {
            "text": "$text",
            "size": { "when": { "eq": ["$style.size", "large"] }, "then": 40, "else": 30 },
            "weight": 600,
            "font": "heading",
            "lineHeight": 1.25
          }
        ]
      },
      {
        "type": "text",
        "paragraphs": [{ "text": { "join": ["$name", "$role"], "with": ", " }, "color": "muted" }]
      }
    ]
  },
  "example": { "text": "We approve once now, at the end of the concept.", "name": "Name", "role": "Role" }
}
```

## What each part is for

- **`purpose`, `avoid`, `rules`**: what an AI reads to choose the card and write for it. Say when to use it, not how it looks.
- **`props`**: the content it receives. Types: `text` (always with `max`), `number`, `integer`, `boolean`, `choice`, `id`, `image`, `icon` (a name, built-in or of the brand), `list`, `object`, and `component` (the data of another card, or `"any"` in a slide).
- **`options`**: how it may look. Every option has a default, and changes only the look, never the content. Templates, decks, slides and single instances can set them.
- **`outputs`**: what it becomes in each format. When something exists only in HTML, such as opening the details of a chart, say what the others show instead.
- **`example`**: realistic data. It is also the first test of the card. Invented figures must be clearly placeholders.

These names are reserved and cannot be props: `item`, `index`, `number`, `count`, `first`, `last`, `label`, `style`, `card`, `id`.

## Body

The body is a tree of nodes. There are no positions: a node says how its children relate, and the engine finds the room.

| Node          | What it does                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| `stack`       | One under the other. `gap`, `valign`                                                                          |
| `row`         | Side by side. Children take a `width` in pixels or a share, `{ "fr": 2 }`. `divider`, `alignParts`, `reverse` |
| `grid`        | Side by side while cells are at least `minWidth`, then in balanced rows                                       |
| `layers`      | One over the other, such as text over a picture                                                               |
| `firstFit`    | Tries each child and keeps the first one that fits                                                            |
| `text`        | One or more paragraphs, optionally inside a `box`                                                             |
| `box`         | A box around another node                                                                                     |
| `line`, `dot` | Small marks                                                                                                   |
| `use`         | Another component. `with` gives its data, `set` fixes data, `style` fixes options                             |
| `draw`        | A calculation block, see below                                                                                |

Every node accepts `if`, `pad`, `before` (extra space above), `grow` (extra height it may take) and `width`.

`stack`, `row` and `grid` repeat a child for each item of a list with `"children": { "each": "$items", "node": { … } }`. They also accept:

- `"connect"`: `arrow`, `line`, `chevron` or `none` between one child and the next;
- `"reveal": true`: one child per click in HTML.

**Colors** are names, never values: `text`, `muted`, `accent`, `accentText`, `onAccent`, `box`, `border`, `neutral`. They adapt to what is behind them, so `text` inside a highlighted box is legible without you doing anything. Over a picture, put the text in a `box` with a `fill` and an `opacity`.

**Sizes** are numbers in pixels on a 1280 x 720 page or, better, brand sizes: `title`, `body`, `small`, `cover`, `section`, with an adjustment such as `body+4`. To make every value of a list as large as fits, use `{ "fit": 104, "of": "$items", "key": "value" }`.

### Expressions

| Form                                                                   | Meaning                                 |
| ---------------------------------------------------------------------- | --------------------------------------- |
| `"$title"`, `"$item.text"`, `"$style.size"`                            | A prop, a field of the item, an option  |
| `"$number"`, `"$index"`, `"$count"`, `"$first"`, `"$last"`             | Position inside a list                  |
| `{ "when": a, "then": b, "else": c }`                                  | A choice                                |
| `{ "match": a, "cases": { "x": b }, "else": c }`                       | One of many                             |
| `{ "join": [a, b], "with": ", " }`                                     | Text put together, skipping empty parts |
| `{ "eq": [a, b] }`, `{ "not": a }`, `{ "all": […] }`, `{ "any": […] }` | Conditions                              |

### Pointing and asking

Text drawn from `"$item.title"` gets the address `approval/flow.steps.2.title` by itself. That is what lets a person click on it and ask for a change, and what lets the engine refuse a change anywhere else. When a whole box is the thing to point at, set `"target": "$item"`.

## When no card fits

An AI that uses the engine does not have to write a card for a one-off drawing. Two components exist for that, and neither of them runs code:

| Component | What it takes                                                       | In PowerPoint    |
| --------- | ------------------------------------------------------------------- | ---------------- |
| `canvas`  | Boxes, ellipses, text, lines, arrows and polygons in free positions | Native, editable |
| `embed`   | Ready-made SVG or HTML, for what a canvas cannot draw               | A picture        |

A canvas accepts colors and text sizes only by their names in the brand, so it cannot leave the brand. An embed is untrusted: it is shown as a picture or inside a frame with no permissions and no network, and markup with scripts, links or outside files is refused with a message. It receives the colors and the font of the brand as CSS variables, but the engine cannot check whether it uses them.

If the same drawing shows up again and again, it deserves a card.

## When a composition is not enough

A card never contains a calculation. Placing a tree, scaling a chart or drawing an arc is the work of a **calculation block**, a TypeScript file in [`packages/engine/src/blocks`](../packages/engine/src/blocks) that a card picks and configures:

```json
"body": { "type": "draw", "block": "tree" }
```

Write one only after trying `grid`, `layers` and `firstFit`. To add a block:

1. Create `blocks/<name>.ts` exporting a `CalculationBlock` ([interface](../packages/engine/src/blocks/block.ts)). `measure` returns the height it needs, the tallest it can be, and how to draw itself in any rectangle in between. Use `UNBOUNDED` when it takes all the room it gets.
2. Register it in [`blocks/index.ts`](../packages/engine/src/blocks/index.ts).
3. Draw with `ctx.pen.text`, `ctx.pen.line` and `ctx.pen.add`. For arcs, funnels, rings and icons, add a `path` element with the geometry of [`shapes.ts`](../packages/engine/src/layout/shapes.ts): HTML draws it as SVG and PowerPoint as an editable custom shape.
4. Give each element the address of its data, with `pathOf("steps.2")`, and pass `ctx.motion` on.
5. When the data cannot be drawn, push a problem to `ctx.problems` saying what to change. Never shrink the text or hide content.

A block draws elements that already exist in the [scene](../packages/engine/src/layout/scene.ts), so it works in every output. A new kind of element needs a renderer for HTML and one for PowerPoint, and deserves a discussion first.

## Checklist

1. Put the file in `cards/components` or `cards/slides`, named after its `id`.
2. `npm run build`, which checks the card against the others.
3. `npm run slides -- prove <id> --out out/proof`: the example, the fewest items, a typical case and as many items as allowed must pass. The case with every field at its limit may fail, as long as the message helps to fix it.
4. `npm run slides -- build out/proof/<id>-typical.json`, and look at the HTML, the PDF and the PowerPoint file.
5. `npm run check`.
