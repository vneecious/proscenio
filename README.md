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

## Slides

<!-- slides:start -->

There are 37 kinds of slide. The pictures use the example brand, and another brand changes the colors, fonts and logo.

### Open, divide and close

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/cover.png" alt="Example of the slide Cover" width="270"><br><b>Cover</b> <code>cover</code><br>Opens the presentation.</td>
<td width="33%" valign="top"><img src="docs/slides/contents.png" alt="Example of the slide Contents" width="270"><br><b>Contents</b> <code>contents</code><br>The parts of the presentation.</td>
<td width="33%" valign="top"><img src="docs/slides/section.png" alt="Example of the slide Section" width="270"><br><b>Section</b> <code>section</code><br>Opens a part of the presentation.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/statement.png" alt="Example of the slide Statement" width="270"><br><b>Statement</b> <code>statement</code><br>A single idea that must be remembered.</td>
<td width="33%" valign="top"><img src="docs/slides/closing.png" alt="Example of the slide Closing" width="270"><br><b>Closing</b> <code>closing</code><br>Ends with the next step.</td>
</tr>
</table>

### Ideas and text

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/key-ideas.png" alt="Example of the slide Key ideas" width="270"><br><b>Key ideas</b> <code>key-ideas</code><br>Ideas of the same level, side by side.</td>
<td width="33%" valign="top"><img src="docs/slides/icon-points.png" alt="Example of the slide Icon points" width="270"><br><b>Icon points</b> <code>icon-points</code><br>A few points that are easy to find again.</td>
<td width="33%" valign="top"><img src="docs/slides/text-columns.png" alt="Example of the slide Text columns" width="270"><br><b>Text columns</b> <code>text-columns</code><br>Only text, in columns.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/before-after.png" alt="Example of the slide Before and after" width="270"><br><b>Before and after</b> <code>before-after</code><br>What changes, or two options face to face.</td>
<td width="33%" valign="top"><img src="docs/slides/testimonial.png" alt="Example of the slide Testimonial" width="270"><br><b>Testimonial</b> <code>testimonial</code><br>What customers say, in their words.</td>
</tr>
</table>

### Numbers and data

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/key-numbers.png" alt="Example of the slide Key numbers" width="270"><br><b>Key numbers</b> <code>key-numbers</code><br>Numbers that tell the story, with optional support.</td>
<td width="33%" valign="top"><img src="docs/slides/data-chart.png" alt="Example of the slide Data chart" width="270"><br><b>Data chart</b> <code>data-chart</code><br>A chart and what to conclude from it.</td>
<td width="33%" valign="top"><img src="docs/slides/dashboard.png" alt="Example of the slide Dashboard" width="270"><br><b>Dashboard</b> <code>dashboard</code><br>A few numbers and one or two charts that explain them.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/data-table.png" alt="Example of the slide Data table" width="270"><br><b>Data table</b> <code>data-table</code><br>Exact information, for reference.</td>
<td width="33%" valign="top"><img src="docs/slides/goals.png" alt="Example of the slide Goals" width="270"><br><b>Goals</b> <code>goals</code><br>Compares what was reached with what was planned.</td>
<td width="33%" valign="top"><img src="docs/slides/conversion.png" alt="Example of the slide Conversion" width="270"><br><b>Conversion</b> <code>conversion</code><br>Shows where people are lost on the way to the goal.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/evaluation.png" alt="Example of the slide Evaluation" width="270"><br><b>Evaluation</b> <code>evaluation</code><br>Compares alternatives, or shows the status of each front of a project.</td>
<td width="33%" valign="top"><img src="docs/slides/pricing.png" alt="Example of the slide Pricing" width="270"><br><b>Pricing</b> <code>pricing</code><br>Presents plans or packages, so that somebody can choose one.</td>
</tr>
</table>

### Processes and structures

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/process.png" alt="Example of the slide Process" width="270"><br><b>Process</b> <code>process</code><br>Steps in sequence, with optional details under them.</td>
<td width="33%" valign="top"><img src="docs/slides/loop.png" alt="Example of the slide Loop" width="270"><br><b>Loop</b> <code>loop</code><br>A process that starts again, such as a routine of improvement.</td>
<td width="33%" valign="top"><img src="docs/slides/hierarchy.png" alt="Example of the slide Hierarchy" width="270"><br><b>Hierarchy</b> <code>hierarchy</code><br>Who or what is under what, at any depth.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/relationships.png" alt="Example of the slide Relationships" width="270"><br><b>Relationships</b> <code>relationships</code><br>How parts feed each other.</td>
<td width="33%" valign="top"><img src="docs/slides/layered.png" alt="Example of the slide Layered" width="270"><br><b>Layered</b> <code>layered</code><br>A structure in layers, from the base to the top.</td>
<td width="33%" valign="top"><img src="docs/slides/quadrants.png" alt="Example of the slide Quadrants" width="270"><br><b>Quadrants</b> <code>quadrants</code><br>A SWOT analysis, or priorities by effort and impact.</td>
</tr>
</table>

### Time and projects

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/roadmap.png" alt="Example of the slide Roadmap" width="270"><br><b>Roadmap</b> <code>roadmap</code><br>When each front of work happens.</td>
<td width="33%" valign="top"><img src="docs/slides/milestones.png" alt="Example of the slide Milestones" width="270"><br><b>Milestones</b> <code>milestones</code><br>Dates that matter, with optional support.</td>
<td width="33%" valign="top"><img src="docs/slides/month-plan.png" alt="Example of the slide Month plan" width="270"><br><b>Month plan</b> <code>month-plan</code><br>An editorial calendar, or the agenda of a month.</td>
</tr>
</table>

### Pictures, products and people

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/photo.png" alt="Example of the slide Photo" width="270"><br><b>Photo</b> <code>photo</code><br>A picture that takes part of the page, beside a few words.</td>
<td width="33%" valign="top"><img src="docs/slides/full-picture.png" alt="Example of the slide Full picture" width="270"><br><b>Full picture</b> <code>full-picture</code><br>One picture on the whole page, with a few words over it.</td>
<td width="33%" valign="top"><img src="docs/slides/gallery.png" alt="Example of the slide Gallery" width="270"><br><b>Gallery</b> <code>gallery</code><br>Shows a set of pictures, such as a campaign or a place.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/illustrated-ideas.png" alt="Example of the slide Illustrated ideas" width="270"><br><b>Illustrated ideas</b> <code>illustrated-ideas</code><br>Presents two to four ideas, places or products with a picture each.</td>
<td width="33%" valign="top"><img src="docs/slides/screenshot.png" alt="Example of the slide Screenshot" width="270"><br><b>Screenshot</b> <code>screenshot</code><br>A whole picture with its explanation beside it.</td>
<td width="33%" valign="top"><img src="docs/slides/device-mockup.png" alt="Example of the slide Device mockup" width="270"><br><b>Device mockup</b> <code>device-mockup</code><br>Presents an app or a site on the device it was made for.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="docs/slides/logos.png" alt="Example of the slide Logos" width="270"><br><b>Logos</b> <code>logos</code><br>Shows who already trusts you.</td>
<td width="33%" valign="top"><img src="docs/slides/team.png" alt="Example of the slide Team" width="270"><br><b>Team</b> <code>team</code><br>Introduces the people behind the work.</td>
</tr>
</table>

### Everything else

<table>
<tr>
<td width="33%" valign="top"><img src="docs/slides/code-sample.png" alt="Example of the slide Code sample" width="270"><br><b>Code sample</b> <code>code-sample</code><br>Code, with an explanation beside it.</td>
<td width="33%" valign="top"><img src="docs/slides/composition.png" alt="Example of the slide Composition" width="270"><br><b>Composition</b> <code>composition</code><br>One to four areas, each with any components. The way out when no other slide fits.</td>
</tr>
</table>

<!-- slides:end -->

## Getting started

Needs Node.js 22 or newer, and Chrome, Chromium or Edge for PDF and PowerPoint.

```bash
npm install
npm run build
npm run slides -- build examples/launch.json   # writes examples/out
npm run slides -- cards                        # what can be used, and when
npm run slides                                 # every command
```

## In an app

The command line draws with the browser of the machine. A server does not need one: `@proscenio/skia` draws the PDF and PowerPoint files by itself. While the packages are not on npm, take their files from here, after the build:

```bash
npm pack -w @proscenio/engine -w @proscenio/cli -w @proscenio/skia
```

In the app, install the three `.tgz` files with `npm install`. The drawing libraries come with the last one. Then:

```ts
import { deckFiles, loadTemplate } from '@proscenio/cli';
import { build } from '@proscenio/engine';
import { skiaArtist } from '@proscenio/skia';

const template = loadTemplate('pirilume', folder);
const { errors, outputs } = await build(deck, skiaArtist, {
  template,
  files: deckFiles(folder),
  formats: ['pdf'],
});
```

It does not draw embeds in HTML, only in SVG.

## Development

```bash
npm run check         # build, types, lint and unit tests: what CI runs
npm run test:visual   # compares the drawings with the approved pictures
npm run test:package  # installs the packages in an empty project and builds a deck
npm run gallery       # draws the slides of this page again, after a card changes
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

[Apache 2.0](LICENSE). Two things inside have licenses of their own: the icons, from [Lucide](packages/engine/licenses/lucide.txt), and the fonts of the example brand, [Manrope](brands/pirilume/fonts/LICENSE-Manrope) and [Figtree](brands/pirilume/fonts/LICENSE-Figtree). Brands and templates kept outside this repository are not covered by its license.
