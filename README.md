# PDF to SVG

Drag a PDF onto the page and it downloads as an SVG ready for laser software:

- Text is converted to outlines, and glyph `<use>` references are expanded to plain paths.
- The size is written in mm, so it imports at true scale. MuPDF on its own writes unitless points, which import at 75%.
- Multi-page PDFs become one SVG with the pages stacked top to bottom.
- Clipping is baked into the geometry: hidden or off-page artwork is cut away, and dashed lines become real dash segments, so the result doesn't depend on the importing software supporting SVG clipping or dash styles. Clipped images (which can't be cut) keep a single clip directly on the image, which LightBurn imports as an image mask (tested in LightBurn 2.2.02).

Compared with LightBurn's built-in PDF import (tested in LightBurn 2.2.01), this tool keeps text, gradients, annotations and dashed lines, crops clipped and off-page artwork, and leaves out hidden layers. See `test/features.pdf` for the test file.
- Everything runs in the browser using [MuPDF.js](https://mupdf.com/) (WASM, loaded from jsDelivr). Files are never uploaded.

Live at <https://pdf2svg.digitools.nz>.

## Editable text

With "Convert text to outlines" turned off, text is written as standard SVG `<text>`, so any SVG editor can use it:

- The font family, size, weight (bold) and style (italic) are written as standard SVG attributes on each `<tspan>`.
- For PDF standard fonts that aren't embedded in the file (Helvetica, Times, Courier), MuPDF uses its own URW stand-ins, so the SVG would name fonts such as "Nimbus Sans". The converter renames them to the common equivalents (Arial, Times New Roman, Courier New).
- Fonts embedded in the PDF are named but not included in the SVG. The font must be installed on the computer that opens the file, or the software substitutes another font.
- "Reflow text" (on by default) gives each line, or each table column, one start position. Without it, every character keeps its exact position from the PDF, which keeps the PDF's exact spacing, but most editors then won't reflow the text when you edit it.

Some font settings may not import into LightBurn because its SVG importer doesn't support them. In LightBurn 2.2.01, bold imports but italic and oblique text comes in as the regular style. The SVG itself still says italic, and other software shows it correctly. Turn on "Convert text to outlines" if the text has to look exactly like the PDF.

## Layout

| Path | What |
| --- | --- |
| `public/index.html` | The page: drop zone, MuPDF conversion, unit fix. |
| `public/vendor/` | Paper.js 0.12.18 (MIT) and its licence, self-hosted. |
| `public/flatten.js` | Cuts paths against clip regions and splits dashed lines (Paper.js). |
| `wrangler.jsonc` | Cloudflare Worker config: static assets from `public/`, custom domain. |
| `test/e2e.mjs` | Opens the page in headless Edge, converts PDFs, saves SVGs to `test/out/`. |
| `test/make-multipage.mjs` | Generates `test/multipage.pdf` (3 mixed-size pages). |
| `test/make-features.mjs` | Generates `test/features.pdf`: images, clipping, gradients, dashes, layers, annotations, off-page content. |
| `test/make-clipped-images.mjs` | Generates `test/clipped-images.pdf`: photos clipped by circles, two shapes, a ring, nested clips, a rotated photo, a photo with an outline, and a photo off the page edge. |
| `test/lightburn/` | LightBurn SVG import probes: what LightBurn reads and uses from SVG. See below. |
| `test/make-fonts.mjs` | Generates `test/fonts.pdf`: standard PDF fonts in every style (not embedded), mixed styles, a table, and three rarely installed OFL display fonts (embedded). Downloads the fonts from google/fonts; needs `npm install`. |

## Develop

```sh
npm install
npx serve public        # any static server; ES modules won't load from file://
npm test                # e2e test (needs Microsoft Edge installed)
```

### LightBurn import probes

`test/lightburn/probes/` holds seven SVG files (geometry, styles, effects, images, text, SVG 2/CSS, clipped images) with about 120 probes. Each probe tests one SVG feature in its own labelled cell. To see what LightBurn actually reads and uses:

1. `npm run lb:probes` regenerates the SVGs (only needed after changing `probes.mjs`).
2. In LightBurn, for each SVG: start a new project, import the SVG without moving it, and save it as `test/lightburn/results/<LightBurn version>/<same name>.lbrn2` (for example `results/2.2.02/01-geometry.lbrn2`). Debug logs (`.txt` / `.log`) can go in the same folder.
3. `npm run lb:score` (or `node test/lightburn/score.mjs <results folder>`) reads the `.lbrn2` files, lines each page up using its frame and corner marker, and checks every probe: shape count and type, position and size, open/closed paths, layer colour, and for text the string, font, bold, italic and height. It prints a summary and writes `test/lightburn/out/report.html`, which shows the SVG and the imported result side by side.

## Deploy

Pushing to `main` deploys automatically via Cloudflare Workers Builds (the repo is connected in the Cloudflare dashboard; deploy command `npx wrangler deploy`). To deploy by hand: `npm run deploy`.

## License

Copyright © 2026 nicholas-a11y. Licensed under the [GNU Affero General Public License v3.0](LICENSE).

Uses [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) 1.28.6, © Artifex Software, Inc., licensed AGPL-3.0. It is loaded unmodified from jsDelivr.

Uses [Paper.js](http://paperjs.org/) 0.12.18 (MIT) for path geometry, served from `public/vendor/` with its licence.
