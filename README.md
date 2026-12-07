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

Download [**features.pdf**](public/demo/features.pdf) (5 pages). Import it into your laser software directly, then convert it on the website and import the SVG. Convert it again with different options to see what each one changes. Each box says what it contains and what each option changes, so you can compare the results side by side:

- **Page 1, Text:** standard fonts and fonts few computers have, bold and italic, text effects, invisible text, letter-spaced, justified and column text, and text in several colours.
- **Page 2, Lines:** line widths, ends and corners, dashed lines, line colours, lines on a filled panel, and shapes with a thick outline.
- **Page 3, Fills and photos:** filled and overlapping shapes, transparency, text on a panel, a colour fade, photos (also turned and mirrored), and a business card at true size: a wood picture with a logo and text on it.
- **Page 4, Cropping, size and PDF features:** lines and photos cropped to shapes, a hidden PDF layer, a 100 × 50 mm rectangle and a 100 mm ruler to measure, artwork running off the page, and a reviewer's comments (PDF annotations).
- **Page 5, Stacking:** one design (panel, photo, text, line) painted in eight different orders.

It uses only eight colours, so it comes in on a handful of layers.

## What it does

- **Keeps text.** As shapes that look exactly like the PDF, or, if you prefer, as text you can still edit.
- **Keeps photos and colour fades.** Colour fades become pictures.
- **Trims what you can't see.** Artwork hidden by cropping or sitting off the page is cut away. Photos cropped to a shape (a circle, a frame) stay cropped.
- **Turns dashed lines into real dashes**, so they cut as dashes.
- **Keeps the real size.** Measurements in the file are in millimetres.
- **Puts every page into one file**, stacked top to bottom with page 1 at the top.
- **Leaves out hidden layers**, as a PDF viewer would.

## Options

The options are folded away under the **Options** button. Next to it, the page says how many options you've changed from the defaults. Your options, and whether the panel is open, are kept for your next visit. **Reset to defaults** sets them all back, and **Undo** puts your settings back until you change another option.

Hover over an option, or a warning on a result, for a short explanation. If you change an option after converting, the result is rebuilt with the new setting. A rebuilt result isn't downloaded automatically: download it from the result.

| Option | What it does |
| --- | --- |
| **Convert text to outlines** (on) | Text becomes shapes, so it looks exactly like the PDF on any computer. Turn it off to keep text editable. Editable text needs the same fonts installed, or another font is used instead. |
| **Reflow text** (on; shown when outlines are off) | Each line of editable text keeps one start position, so the words flow normally when you edit them. Turn it off to keep every letter exactly where the PDF puts it. |
| **Outline missing fonts** (off; shown when outlines are off) | Text in fonts that aren't installed on your computer becomes shapes, so it still looks like the PDF. All other text stays editable. |
| **Crop hidden and off-page artwork** (on) | Cuts lines and shapes down to the part that's visible in the PDF, and removes photos that are entirely hidden. Turn it off to get everything in the PDF, including hidden parts. Photos cropped to a shape stay cropped either way, as the whole photo with a clip (an image mask in laser software). |
| **Split dashed lines into dashes** (on) | Each dash becomes its own line. Turn it off to keep a dashed line as one line with a dash style. |
| **Outline thick lines** (off) | Lines at least 0.2 mm wide become filled shapes of their real width, so they engrave the way the PDF shows them. Thinner lines stay lines, for cutting. |
| **Cut covered areas out of fills** (off) | Whatever is drawn on top (text, shapes, photos) is cut out of the filled shapes, photos and text-as-shapes below it, so an engraving matches what the PDF shows instead of engraving overlaps twice. Lines don't cut. Editable text isn't cut, so editable text the PDF hides still shows. |
| **Remove duplicates** (on) | Lines and shapes the PDF draws more than once in the same place come in once, so they aren't cut or engraved again and again. The drawing looks the same. |
| **Add page outlines** (off) | Draws a thin rectangle around each page, in its own colour, to help you position the design on your material. It isn't part of the PDF, so it's off unless you turn it on. |
| **Download automatically** (off) | Saves the SVG as soon as it's ready. Otherwise, click **Download as .svg** on the result. |

Inside LightBurn the options look a little different: see [Using it inside LightBurn](#using-it-inside-lightburn).

## Using it inside LightBurn

You can add the website to LightBurn as a web tool, from LightBurn's **Web Tools** menu. It then opens in a window inside LightBurn, and works a little differently there:

- **Every download goes straight into your open project.** LightBurn imports it, so each result has an **Import as .lbrn2** or **Import as .svg** button.
- **The options are laid out with a short explanation of each**, under two switches: **Import as LightBurn project (.lbrn2)** and **Import immediately**. Next to the **Options** button, the page shows which file type it imports.

**Import as LightBurn project (.lbrn2)** (on) makes a LightBurn project file as well as the SVG, and imports that instead; LightBurn asks whether to import it. Compared with the SVG, the project file:

- with **Keep text editable** on, keeps text as LightBurn text, with its font, size, bold and italic;
- keeps **cropped photos** whole, with a mask on the T1 layer that shows only the visible part;
- puts **page outlines** on the T2 layer, so they help you line up the design but aren't sent to the laser;
- puts each colour on its own layer, matching the nearest LightBurn layer colour.

Switching it changes the text settings below to suit the file type. The graphics settings stay as they are. You can still change any of them afterwards.

| Option | Project (.lbrn2) | SVG | What it does |
| --- | --- | --- | --- |
| **Import immediately** | On | On | Imports each result as soon as it's ready. A result with a warning waits for you. |
| **Text: Keep text editable** | Off | Off | Text you can retype, with its font. Needs the PDF's fonts installed. In the SVG some styles, such as italic, may not come through LightBurn's SVG import. Off: text becomes shapes that look exactly like the PDF. |
| **Text: Outline missing fonts** | On | Off | Text in fonts your computer doesn't have becomes shapes; the rest stays editable. |
| **Text: Reflow text** | On | On | Each line flows normally as you edit it. Off: every letter stays where the PDF puts it. |
| **Graphics: Crop hidden and off-page artwork** | On | On | Keeps only what the PDF shows. Cropped photos keep their mask either way. |
| **Graphics: Split dashed lines into dashes** | On | On | Each dash cuts as a dash. Off: a dashed line is one solid line. |
| **Graphics: Outline thick lines** | Off | Off | Lines 0.2 mm or wider become fills of their real width. Thin lines stay lines. |
| **Graphics: Cut covered areas out of fills** | Off | Off | What's on top is cut out of the fills below, so overlaps aren't engraved twice. Text you edit afterwards keeps the old cut-out. |
| **Graphics: Remove duplicates** | On | On | Lines and shapes drawn more than once in the same place come in once, so they aren't cut twice. |
| **Graphics: Add page outlines** | Off | Off | A rectangle around each page, to line the design up on your material. In the project it's on tool layer T2, so it isn't cut. In the SVG it's blue and lands on layer C14, or on T2 if 'Allow Importing to Tool Layers' is enabled in LightBurn. On C14, turn that layer off so it isn't cut. |
| **Layers: Order layers like the PDF** | On | (project only) | Sets the order of the project's layers so that what's on top in the PDF is drawn on top in LightBurn. |
| **Layers: Text layer** | By colour | (project only) | Puts all text on one layer of your choice. |
| **Layers: Vectors layer** | By colour | (project only) | Puts all lines and shapes (everything but text and images) on one layer of your choice. |
| **Layers: Images layer** | C00 | (project only) | Puts all photos and images on one layer of your choice. |

- **Which layer is drawn on top:** LightBurn stacks overlapping shapes by layer: a layer further down the Cuts/Layers list is drawn on top, and is also sent to the laser later. "Order layers like the PDF" sets that order in the project file, but LightBurn only uses it when you choose **Open** in its prompt. LightBurn only asks Open or Import while the drawing is empty: once it has shapes, every result is imported, so use **File > New** to get the choice back. **Import** keeps your project's own layer order, which in a new project is by layer number. So if text is hidden under a filled shape after an import, move its layer down the list, or choose a high-numbered **Text layer** before converting. The order is per layer, not per shape: when a layer is partly above and partly below another, the larger overlap decides.
- **Outlined and invisible text:** with text editable, text the PDF draws as an outline (or as fill and outline) comes in as shapes, because SVG text would show it solid. Invisible text, such as the searchable text on a scanned page, is left out.
- **Missing fonts:** with text editable and "Outline missing fonts" on, text in fonts you don't have comes in as shapes, and the result says which fonts were outlined. With it off, the result warns about those fonts instead, with two links: outline just those fonts, or make all text into shapes. A result with a warning isn't imported straight away, and "Import immediately" switches off, so you can read the warning first.
- **Editable text** comes in with LightBurn's own spacing, so lines can be a little longer or shorter than in the PDF. For an exact match, turn off "Keep text editable": the text can't be retyped then.
- **Changing an option rebuilds the result without importing it again**, so you can try settings without adding copies to your project. The button of the file that was imported says **Imported ✓** under it; click a button to import that file.
- **The Demo PDF link** opens in your web browser instead of importing the PDF.

## Good to know

- **Line thickness isn't kept**, only the centre of each line, unless "Outline thick lines" is on. Then lines 0.2 mm or wider become filled shapes of their width.
- **See-through effects are drawn solid.**
- **Colour fades become pictures**, not vector shapes.
- **Editable text** needs the fonts installed, and italic may come in upright. The result warns about fonts that aren't installed. Keep "Convert text to outlines" on for an exact match.
- **Scanned PDFs stay pictures.** A scan isn't traced into lines.
- **Comments added in a PDF viewer** (boxes, highlights) are included, as they appear on the page.
- **PDFs that need a password to open** aren't supported.
- **The first visit loads about 10 MB** (the PDF engine). After that, it's cached.

## Languages

The page is in English, Spanish (Spain and Latin America), German, French, Portuguese (Brazil and Portugal), Italian and Dutch. It starts in the language you chose last time, or else the best match for your browser's languages; the picker at the top changes it. The choice is also put in the address as `?lang=` (for example `?lang=fr`), so a shared link opens in the same language.

## For developers

Everything runs in the browser using [MuPDF.js](https://mupdf.com/) (WASM, loaded from jsDelivr) and [Paper.js](http://paperjs.org/) for geometry. The page is hosted as static files on Cloudflare Workers.

### How the conversion works

1. MuPDF draws every page into one SVG, stacked with a 5 mm gap. Text is written as outlines, or as `<text>`.
2. The size is rewritten in mm. MuPDF writes unitless points, which import at 75%.
3. `<use>` references (glyphs, repeated images) are expanded into plain elements.
4. With editable text, MuPDF's URW stand-in font names (Nimbus Sans, Nimbus Roman, Nimbus Mono PS) are renamed to Arial, Times New Roman and Courier New. Bold and italic are written on each `<tspan>`. Reflow keeps one x position per line or column. Text drawn as an outline, in fonts to outline, and invisible text go through `outline-fonts.js`: a device between the page and MuPDF's SVG writer that draws the first two as shapes and drops the third. A first run of each page finds "fill and outline" text, so its fill becomes a shape too.
5. `flatten.js` cuts paths against their clip regions (curves stay curves) and splits dashed strokes into dash segments. Clipped images can't be cut, so each keeps one combined clip directly on the `<image>`, which laser software can use as an image mask. When asked, it also turns thick lines into their filled outline (paperjs-offset), and cuts what's painted on top out of the fills and images below (knockout). With editable text, the knockout is worked out on the same drawing with text drawn as shapes (glyphs are marked `class="glyph"`), then the same cuts are made in the editable version.
6. With "Import as LightBurn project" (inside LightBurn), `lbrn2.js` reads the finished SVG (geometry from Paper.js, positions and styles from the browser) and writes a .lbrn2 project: paths, text, embedded images with their clips as masks, and page outlines on a tool layer. The SVG itself is unchanged.

Laser software usually reads only part of the SVG standard, so the output sticks to plain, widely supported features: absolute positions, keyword `bold`, hex colours, embedded images, and clips only where they can't be baked into geometry.

### Files

| Path | What |
| --- | --- |
| `public/index.html` | The page: drop zone, options, MuPDF conversion, text and unit fixes. |
| `public/flatten.js` | Cuts paths against clip regions, splits dashed lines, keeps image clips (Paper.js). |
| `public/outline-fonts.js` | Draws text in chosen fonts as outlines while other text stays text, for "Outline missing fonts" (a MuPDF device between the page and the SVG writer). |
| `public/i18n.js` | The page's languages: picks one, fills in the marked text, plurals and numbers. Knows nothing about this app. |
| `public/i18n/` | `en.json`, the English text (the source of truth), and one file per language with each string and the English it translates. |
| `public/lbrn2.js` | Converts the final SVG into a LightBurn project file (.lbrn2), for "Import as LightBurn project". |
| `public/vendor/` | Paper.js 0.12.18 and paperjs-offset 2.2.2 (both MIT) with their licences, self-hosted. |
| `public/demo/features.pdf` | The demo PDF, served with the site: a copy of `test/features.pdf`, written by `test/make-features.mjs`. |
| `tools/i18n.mjs`, `tools/i18n-guide.md` | Keep the translations up to date: which strings are new or changed in English, just those to translate, and taking them back in. |
| `test/e2e.mjs` | Opens the page in headless Edge, converts the test PDFs, saves SVGs and .lbrn2 files to `test/out/`. |
| `test/make-demo.mjs` | Generates `test/pdf2svg-demo.pdf`, the earlier demo, kept as a test. Labels are drawn as outlines so they survive any import. |
| `test/make-features.mjs` | Generates `test/features.pdf` and the demo copy in `public/demo/`. Page 1: text and fonts. Page 2: lines. Page 3: fills, text on fills, photos. Page 4: cropping, true size (100 × 50 mm rectangle, 100 mm ruler), hidden layer, comments (annotations), off-page content. Page 5: one design in eight stacking orders. Each box says what it contains and what each option changes; it uses only eight colours, so it lands on few layers. |
| `test/make-clipped-images.mjs` | Generates `test/clipped-images.pdf`: photos clipped in the ways PDFs commonly do it. |
| `test/make-text.mjs` | Generates `test/text.pdf`, 6 pages of the ways text can be drawn and stored: page 1 is `features.pdf`'s text page; then text as paint and geometry (on a curve, as a clip, gradient and pattern fills, see-through, kerning, warps, shadows); typography and languages (ligatures, small caps, Arabic, Hindi, Chinese, emoji…, laid out by Edge, which shapes them); how text is stored (wrong or missing text maps, ActualText, a Type 3 font, layers, vertical writing); comments and form fields. Fonts are cached in `test/.font-cache/`. `test/text-signed.pdf` is the same file with a real digital signature in box 59, added in Acrobat (it can't be made here). |
| `test/make-fonts.mjs` | Generates `test/fonts.pdf`: standard fonts in every style, mixed styles, a table, rarely installed embedded fonts. |
| `test/make-multipage.mjs` | Generates `test/multipage.pdf` (3 mixed-size pages). |
| `wrangler.jsonc` | Cloudflare Worker config: static assets from `public/`, custom domain. |

The generators for `features.pdf` (the demo), `pdf2svg-demo.pdf`, `fonts.pdf` and `text.pdf` download OFL fonts from google/fonts and need `npm install` (MuPDF.js); `text.pdf` also needs Microsoft Edge.

### Develop

```sh
npm install
npx serve public        # any static server; ES modules won't load from file://
npm test                # translations up to date, then the e2e test (needs Microsoft Edge installed)
```

### Changing the page's text

All visible text is in `public/i18n/en.json`; the page refers to it by key (`data-i18n` in the HTML, `t("key")` in the script). After changing English text, bring the translations up to date: `node tools/i18n.mjs todo` lists only the strings that are new or changed, with what they were; translate those (by AI or by hand) and take them back in with `node tools/i18n.mjs apply`. `npm test` fails while any language is out of date. Details: `tools/i18n-guide.md`.

### Deploy

Pushing to `main` deploys automatically via Cloudflare Workers Builds (deploy command `npx wrangler deploy`). To deploy by hand: `npm run deploy`.

## License

Copyright © 2026 nicholas-a11y. Licensed under the [GNU Affero General Public License v3.0](LICENSE).

Uses [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) 1.28.6, © Artifex Software, Inc., licensed AGPL-3.0. It is loaded unmodified from jsDelivr.

Uses [Paper.js](http://paperjs.org/) 0.12.18 (MIT) for path geometry, and [paperjs-offset](https://github.com/glenzli/paperjs-offset) 2.2.2 (MIT) to outline thick lines, both served from `public/vendor/` with their licences.
