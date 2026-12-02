// Writes the LightBurn import probe SVGs to test/lightburn/probes/.
// Import each into LightBurn, save as .lbrn2 into test/lightburn/results/<LightBurn version>/
// with the same base name (e.g. 01-geometry.lbrn2), then run score.mjs.
import fs from "fs";
import * as mupdf from "mupdf";
import { FILES, IMAGES, buildSvg } from "./probes.mjs";

const out = new URL("probes/", import.meta.url);
fs.mkdirSync(out, { recursive: true });

// 60 x 40 px test image: colour field + dark disc, so orientation and stretching are visible.
function makePixmap(cs, alpha, pixel) {
  const W = 60, H = 40;
  const pm = new mupdf.Pixmap(cs, [0, 0, W, H], alpha);
  const px = pm.getPixels(), n = pm.getNumberOfComponents(); // includes alpha
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = pixel(x, y, W, H);
    for (let k = 0; k < n; k++) px[(y * W + x) * n + k] = v[k];
  }
  return pm;
}
const disc = (x, y) => Math.hypot(x - 42, y - 16) < 9;
const b64 = (u8) => Buffer.from(u8).toString("base64");
const rgb = makePixmap(mupdf.ColorSpace.DeviceRGB, false, (x, y, W, H) =>
  disc(x, y) ? [30, 30, 60] : [(x * 255 / (W - 1)) | 0, (y * 255 / (H - 1)) | 0, 160]);
IMAGES.png = b64(rgb.asPNG());
IMAGES.jpg = b64(rgb.asJPEG(85));
IMAGES.alpha = b64(makePixmap(mupdf.ColorSpace.DeviceRGB, true, (x, y) =>
  disc(x, y) ? [200, 0, 0, 255] : [0, 0, 200, x < 30 ? 0 : 128]).asPNG());
IMAGES.gray = b64(makePixmap(mupdf.ColorSpace.DeviceGray, false, (x, y, W) =>
  [disc(x, y) ? 0 : (x * 255 / (W - 1)) | 0]).asPNG());
IMAGES.bw = b64(makePixmap(mupdf.ColorSpace.DeviceGray, false, (x, y) =>
  [disc(x, y) || (x + y) % 8 < 2 ? 0 : 255]).asPNG());
fs.writeFileSync(new URL("probe-image.png", out), rgb.asPNG());

for (const f of FILES) {
  fs.writeFileSync(new URL(`${f.name}.svg`, out), buildSvg(f));
  console.log(`wrote test/lightburn/probes/${f.name}.svg (${f.probes.length} probes)`);
}
