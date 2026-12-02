// Writes test/clipped-images.pdf: one A4 page of photos clipped in the ways PDFs commonly do it,
// to check that clipped images keep their clip (as a LightBurn image mask) after conversion.
// Each cell is labelled with what a correct result looks like. Needs the mupdf devDependency.
import fs from "fs";
import * as mupdf from "mupdf";

const doc = new mupdf.PDFDocument();

// 120 x 80 px photo-like image: colour field, dark disc, white grid lines (so cropping is easy to see).
const IW = 120, IH = 80;
const px = new Uint8Array(IW * IH * 3); // raw bytes (a JS string would be stored UTF-8 encoded)
for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) {
  const disc = Math.hypot(x - 84, y - 32) < 18, grid = x % 20 === 0 || y % 20 === 0;
  px.set(disc ? [30, 30, 60] : grid ? [255, 255, 255] : [(x * 255 / (IW - 1)) | 0, (y * 255 / (IH - 1)) | 0, 160], (y * IW + x) * 3);
}
const imgDict = doc.newDictionary();
for (const [k, v] of [["Type", doc.newName("XObject")], ["Subtype", doc.newName("Image")], ["Width", IW], ["Height", IH],
  ["ColorSpace", doc.newName("DeviceRGB")], ["BitsPerComponent", 8]]) imgDict.put(k, v);
const img = doc.addStream(px, imgDict);
const font = doc.newDictionary();
for (const [k, v] of [["Type", doc.newName("Font")], ["Subtype", doc.newName("Type1")], ["BaseFont", doc.newName("Helvetica")]]) font.put(k, v);
const res = doc.newDictionary(), xo = doc.newDictionary(), fonts = doc.newDictionary();
xo.put("Im1", doc.addObject(img)); fonts.put("F1", doc.addObject(font));
res.put("XObject", xo); res.put("Font", fonts);

const K = 0.5523;
const circle = (cx, cy, r) => `${cx + r} ${cy} m ${cx + r} ${cy + K * r} ${cx + K * r} ${cy + r} ${cx} ${cy + r} c ` +
  `${cx - K * r} ${cy + r} ${cx - r} ${cy + K * r} ${cx - r} ${cy} c ${cx - r} ${cy - K * r} ${cx - K * r} ${cy - r} ${cx} ${cy - r} c ` +
  `${cx + K * r} ${cy - r} ${cx + r} ${cy - K * r} ${cx + r} ${cy} c h `;
const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);
const photo = (x, y, w, h) => `q ${w} 0 0 ${h} ${x} ${y} cm /Im1 Do Q\n`;

// 2 columns x 4 rows of 240 x 150 pt cells; photo area 180 x 120 at (x+30, y+10).
const COL = [40, 320], ROW = [640, 450, 260, 70];
let c = "";
const cell = (i, title, expect, body) => {
  const x = COL[i % 2], y = ROW[Math.floor(i / 2)];
  c += `0 g BT /F1 10 Tf ${x} ${y + 150} Td (${esc(title)}) Tj ET\n0.4 g BT /F1 7 Tf ${x} ${y + 140} Td (${esc(expect)}) Tj ET 0 g\n`;
  c += body(x + 30, y + 10, x + 120, y + 70);
};

cell(0, "1. Circle clip", "Photo shows only inside a circle.", (x, y, cx, cy) =>
  `q ${circle(cx, cy, 55)}W n ${photo(x, y, 180, 120)}Q\n`);
cell(1, "2. Rounded-rect style clip (two circles)", "Two round windows onto one photo.", (x, y, cx, cy) =>
  `q ${circle(cx - 45, cy, 40)}${circle(cx + 45, cy, 40)}W n ${photo(x, y, 180, 120)}Q\n`);
cell(2, "3. Ring (even-odd clip)", "Photo in a ring; centre is empty.", (x, y, cx, cy) =>
  `q ${circle(cx, cy, 55)}${circle(cx, cy, 25)}W* n ${photo(x, y, 180, 120)}Q\n`);
cell(3, "4. Nested clips", "Rect clip (left 2/3) then circle: a circle cut flat on the right.", (x, y, cx, cy) =>
  `q ${x} ${y} 120 120 re W n q ${circle(cx, cy, 55)}W n ${photo(x, y, 180, 120)}Q Q\n`);
cell(4, "5. Rotated photo, upright clip", "Photo turned 20 degrees, cut to an upright square.", (x, y, cx, cy) =>
  `q ${cx - 50} ${cy - 50} 100 100 re W n q 1 0 0 1 ${cx} ${cy} cm 0.9397 0.342 -0.342 0.9397 0 0 cm ${photo(-90, -60, 180, 120)}Q Q\n`);
cell(5, "6. Clip larger than photo", "Whole photo, no clip needed.", (x, y) =>
  `q ${x - 20} ${y - 5} 220 130 re W n ${photo(x, y, 180, 120)}Q\n`);
cell(6, "7. Photo + outline under one clip", "Photo and frame both cut to the circle.", (x, y, cx, cy) =>
  `q ${circle(cx, cy, 55)}W n ${photo(x, y, 180, 120)}1 0 0 RG 2 w ${cx - 70} ${cy - 40} 140 80 re S Q 0 G 1 w\n`);
cell(7, "8. Photo partly off the page", "Right part beyond the page edge is cut off.", (x, y) =>
  photo(x + 130, y, 180, 120));

doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, c));
fs.writeFileSync(new URL("clipped-images.pdf", import.meta.url), doc.saveToBuffer("compress").asUint8Array());
console.log("wrote test/clipped-images.pdf");
