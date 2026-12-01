# PDF to SVG

Drag a PDF onto the page and it downloads as an SVG ready for laser software:

- Text is converted to outlines, and glyph `<use>` references are expanded to plain paths.
- The size is written in mm, so it imports at true scale. MuPDF on its own writes unitless points, which import at 75%.
- Multi-page PDFs become one SVG with the pages stacked top to bottom.
- Clipping is baked into the geometry: hidden or off-page artwork is cut away, and dashed lines become real dash segments, so the result doesn't depend on the importing software supporting SVG clipping or dash styles.

Compared with LightBurn's built-in PDF import (tested in LightBurn 2.2.01), this tool keeps text, gradients, annotations and dashed lines, crops clipped and off-page artwork, and leaves out hidden layers. See `test/features.pdf` for the test file.
- Everything runs in the browser using [MuPDF.js](https://mupdf.com/) (WASM, loaded from jsDelivr). Files are never uploaded.

Live at <https://pdf2svg.digitools.nz>.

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

## Develop

```sh
npm install
npx serve public        # any static server; ES modules won't load from file://
npm test                # e2e test (needs Microsoft Edge installed)
```

## Deploy

Pushing to `main` deploys automatically via Cloudflare Workers Builds (the repo is connected in the Cloudflare dashboard; deploy command `npx wrangler deploy`). To deploy by hand: `npm run deploy`.

## License

Copyright © 2026 nicholas-a11y. Licensed under the [GNU Affero General Public License v3.0](LICENSE).

Uses [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) 1.28.6, © Artifex Software, Inc., licensed AGPL-3.0. It is loaded unmodified from jsDelivr.

Uses [Paper.js](http://paperjs.org/) 0.12.18 (MIT) for path geometry, served from `public/vendor/` with its licence.
