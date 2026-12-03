# PDF to SVG

PDF to SVG turns a PDF into an SVG file that laser software such as LightBurn can open. It keeps the text, photos, colour fades and the real size in millimetres, so what you import looks like the PDF and measures the same. It runs in your browser: your file is never uploaded.

It was designed for people using software like LightBurn, and so far it has been tested mainly with LightBurn 2.2.

**Use it at <https://pdf2svg.digitools.nz>.**

## When it helps

- **You want to edit the text afterwards**, for example to change a name or fix a typo. Turn off "Convert text to outlines" and the text stays editable, flowing normally as you type.
- **Your software works best with SVG**, or doesn't open PDFs at all. The result is a plain, standard SVG at true size that most laser and design programs open.
- **You want to tidy the design first** in a program like Inkscape or Illustrator, then send it to the laser.
- **Your software's own PDF import is older** and drops text, fades or cropping. Newer versions of some programs import PDFs well, so try the demo PDF below both ways and use whichever gives the better result.

## Try it with the demo PDF

Download [**pdf2svg-demo.pdf**](public/demo/pdf2svg-demo.pdf) (3 pages). Import it into your laser software directly, then convert it on the website and import the SVG. Each box on the demo pages says what you should see, so you can compare the two results side by side:

- **Page 1, Text:** everyday fonts, bold and italic, a decorative font, a table, angled text, small print, a name tag.
- **Page 2, Graphics:** a photo, a colour fade, dashed lines, artwork and photos cropped to shapes, colours, shapes with holes, a hidden layer, a PDF comment, and artwork running off the page.
- **Page 3, Size and limits:** a 100 × 50 mm rectangle to measure, a scanned note, and the known limitations below.

## What it does

- **Keeps text.** As shapes that look exactly like the PDF, or, if you prefer, as text you can still edit.
- **Keeps photos and colour fades.** Colour fades become pictures.
- **Trims what you can't see.** Artwork hidden by cropping or sitting off the page is cut away. Photos cropped to a shape (a circle, a frame) stay cropped.
- **Turns dashed lines into real dashes**, so they cut as dashes.
- **Keeps the real size.** Measurements in the file are in millimetres.
- **Puts every page into one file**, stacked top to bottom with page 1 at the top.
- **Leaves out hidden layers**, as a PDF viewer would.

## Options

Hover over an option, or a warning on a result, for a short explanation. If you change an option after converting, the result is rebuilt with the new setting. A rebuilt result isn't downloaded automatically: download it from the result.

| Option | What it does |
| --- | --- |
| **Convert text to outlines** (on) | Text becomes shapes, so it looks exactly like the PDF on any computer. Turn it off to keep text editable. Editable text needs the same fonts installed, or another font is used instead. |
| **Reflow text** (on; shown when outlines are off) | Each line of editable text keeps one start position, so the words flow normally when you edit them. Turn it off to keep every letter exactly where the PDF puts it. |
| **Outline missing fonts** (off; shown when outlines are off) | Text in fonts that aren't installed on your computer becomes shapes, so it still looks like the PDF. All other text stays editable. |
| **Crop hidden and off-page artwork** (on) | Cuts lines and shapes down to the part that's visible in the PDF, and keeps photos cropped to their shape. Turn it off to get everything in the PDF, including hidden parts. |
| **Split dashed lines into dashes** (on) | Each dash becomes its own line. Turn it off to keep a dashed line as one line with a dash style. |
| **Add page outlines** (off) | Draws a thin rectangle around each page, in its own colour, to help you position the design on your material. It isn't part of the PDF, so it's off unless you turn it on. |
| **Convert to lbrn2** (off; shown only inside LightBurn) | Also makes a LightBurn project file (.lbrn2), shown as a second result. See [Using it inside LightBurn](#using-it-inside-lightburn). |
| **Download automatically** (off; on when opened as a web tool in LightBurn) | Saves the result as soon as it's ready: the .lbrn2 project when "Convert to lbrn2" is on, otherwise the SVG. Otherwise, download it from the result. |

## Using it inside LightBurn

You can add the website to LightBurn as a web tool, from LightBurn's **Web Tools** menu. It then opens in a window inside LightBurn, and works a little differently there:

- **Every download goes straight into your open project.** LightBurn imports it, so the result's link says **Import** instead of Download.
- **The options start set for LightBurn:** "Convert to lbrn2" and "Download automatically" are on, and "Convert text to outlines" is off, so each converted PDF is imported as soon as it's ready as a project with editable text. If a font is missing, you're warned first (see below).
- **"Convert to lbrn2" is available.** It makes a LightBurn project file as well as the SVG. With "Download automatically" on, the project file is imported instead of the SVG, and LightBurn asks whether to import it. Compared with the SVG, the project file:
  - keeps **editable text** as LightBurn text, with its font, size, bold and italic;
  - keeps **cropped photos** whole, with a mask on the T1 layer that shows only the visible part;
  - puts **page outlines** on the T2 layer, so they help you line up the design but aren't sent to the laser;
  - puts each colour on its own layer, matching the nearest LightBurn layer colour.
- **The Demo PDF link** opens in your web browser instead of importing the PDF.
- **Changing an option rebuilds the result without importing it again**, so you can try settings without adding copies to your project. Click **Import** on the result you want.

### Suggested settings

| Option | Most editable | Most accurate |
| --- | --- | --- |
| Convert to lbrn2 | On | On |
| Convert text to outlines | **Off**: text stays editable | **On**: text looks exactly like the PDF |
| Reflow text | On | (not shown) |
| Outline missing fonts | On | (not shown) |
| Crop hidden and off-page artwork | On | On |
| Split dashed lines into dashes | **Off**: a dashed line stays one line you can edit (it cuts solid) | **On**: each dash cuts as a dash |
| Add page outlines | Your choice | On, to place the design against the page |
| Download automatically | On | On |

- **Missing fonts are flagged.** With text kept editable, the result warns about any font that isn't installed on your computer. The warning has two links: outline just those fonts, or convert all text to outlines. A result with a warning isn't imported automatically, and "Download automatically" switches off, so you can read the warning before you import.
- **"Outline missing fonts"** does the first of those for every PDF: text in missing fonts becomes shapes, and the rest stays editable. The result then says which fonts were outlined, and is imported as usual.
- **Most editable** needs the PDF's fonts installed on your computer. LightBurn replaces a missing font with your default font (usually Arial), and lays out text with its own spacing, so lines can come out a little longer or shorter than in the PDF.
- **Most accurate** needs no fonts and matches the PDF exactly, but the text can't be retyped.
- **A good middle ground:** "Most accurate", but with "Convert text to outlines" off. The artwork stays exact and the text is editable. Turn on "Outline missing fonts" too, and any text whose font you don't have comes in as shapes instead of in the wrong font.
- **Keep "Crop hidden and off-page artwork" on** in both. Turned off, you also get artwork the PDF hides, and photos come in uncropped.

## Good to know

- **Line thickness isn't kept**, only the centre of each line. Thick outlines become thin lines.
- **See-through effects are drawn solid.**
- **Colour fades become pictures**, not vector shapes.
- **Editable text** needs the fonts installed, and italic may come in upright. The result warns about fonts that aren't installed. Keep "Convert text to outlines" on for an exact match.
- **Scanned PDFs stay pictures.** A scan isn't traced into lines.
- **Comments added in a PDF viewer** (boxes, highlights) are included, as they appear on the page.
- **PDFs that need a password to open** aren't supported.
- **The first visit loads about 10 MB** (the PDF engine). After that, it's cached.

## For developers

Everything runs in the browser using [MuPDF.js](https://mupdf.com/) (WASM, loaded from jsDelivr) and [Paper.js](http://paperjs.org/) for geometry. The page is hosted as static files on Cloudflare Workers.

### How the conversion works

1. MuPDF draws every page into one SVG, stacked with a 5 mm gap. Text is written as outlines, or as `<text>`.
2. The size is rewritten in mm. MuPDF writes unitless points, which import at 75%.
3. `<use>` references (glyphs, repeated images) are expanded into plain elements.
4. With editable text, MuPDF's URW stand-in font names (Nimbus Sans, Nimbus Roman, Nimbus Mono PS) are renamed to Arial, Times New Roman and Courier New. Bold and italic are written on each `<tspan>`. Reflow keeps one x position per line or column.
5. `flatten.js` cuts paths against their clip regions (curves stay curves) and splits dashed strokes into dash segments. Clipped images can't be cut, so each keeps one combined clip directly on the `<image>`, which laser software can use as an image mask.
6. With "Convert to lbrn2", `lbrn2.js` reads the finished SVG (geometry from Paper.js, positions and styles from the browser) and writes a .lbrn2 project: paths, text, embedded images with their clips as masks, and page outlines on a tool layer. The SVG itself is unchanged.

Laser software usually reads only part of the SVG standard, so the output sticks to plain, widely supported features: absolute positions, keyword `bold`, hex colours, embedded images, and clips only where they can't be baked into geometry.

### Files

| Path | What |
| --- | --- |
| `public/index.html` | The page: drop zone, options, MuPDF conversion, text and unit fixes. |
| `public/flatten.js` | Cuts paths against clip regions, splits dashed lines, keeps image clips (Paper.js). |
| `public/outline-fonts.js` | Draws text in chosen fonts as outlines while other text stays text, for "Outline missing fonts" (a MuPDF device between the page and the SVG writer). |
| `public/lbrn2.js` | Converts the final SVG into a LightBurn project file (.lbrn2), for "Convert to lbrn2". |
| `public/vendor/` | Paper.js 0.12.18 (MIT) and its licence, self-hosted. |
| `public/demo/pdf2svg-demo.pdf` | The 3-page demo PDF, generated by `test/make-demo.mjs`, served with the site. |
| `test/e2e.mjs` | Opens the page in headless Edge, converts the test PDFs and the demo, saves SVGs and .lbrn2 files to `test/out/`. |
| `test/make-demo.mjs` | Generates the demo PDF. Labels are drawn as outlines so they survive any import. |
| `test/make-features.mjs` | Generates `test/features.pdf`: images, clipping, gradients, dashes, layers, annotations, off-page content. |
| `test/make-clipped-images.mjs` | Generates `test/clipped-images.pdf`: photos clipped in the ways PDFs commonly do it. |
| `test/make-fonts.mjs` | Generates `test/fonts.pdf`: standard fonts in every style, mixed styles, a table, rarely installed embedded fonts. |
| `test/make-multipage.mjs` | Generates `test/multipage.pdf` (3 mixed-size pages). |
| `wrangler.jsonc` | Cloudflare Worker config: static assets from `public/`, custom domain. |

The generators for the demo and `fonts.pdf` download OFL fonts from google/fonts and need `npm install` (MuPDF.js).

### Develop

```sh
npm install
npx serve public        # any static server; ES modules won't load from file://
npm test                # e2e test (needs Microsoft Edge installed)
```

### Deploy

Pushing to `main` deploys automatically via Cloudflare Workers Builds (deploy command `npx wrangler deploy`). To deploy by hand: `npm run deploy`.

## License

Copyright © 2026 nicholas-a11y. Licensed under the [GNU Affero General Public License v3.0](LICENSE).

Uses [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) 1.28.6, © Artifex Software, Inc., licensed AGPL-3.0. It is loaded unmodified from jsDelivr.

Uses [Paper.js](http://paperjs.org/) 0.12.18 (MIT) for path geometry, served from `public/vendor/` with its licence.
