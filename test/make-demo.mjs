// Writes public/demo/pdf2svg-demo.pdf (served with the site): a 3-page demo to import into laser software two ways, directly and
// after converting it with PDF2SVG, to compare the results. Every box has a title and a "You should
// see" line describing the correct result.
//
// The titles and descriptions are drawn as vector outlines, not as PDF text, so they stay readable
// however the PDF is imported. Only the boxes that test text use real PDF text.
//
// Needs the mupdf devDependency; downloads one SIL Open Font License font from the google/fonts repo.
import fs from "fs";
import * as mupdf from "mupdf";

const doc = new mupdf.PDFDocument();
const dict = (entries) => { const d = doc.newDictionary(); for (const [k, v] of Object.entries(entries)) d.put(k, v); return d; };
const name = (n) => doc.newName(n);

/* ---------- fonts ---------- */

const std = (base) => doc.addObject(dict({ Type: name("Font"), Subtype: name("Type1"), BaseFont: name(base), Encoding: name("WinAnsiEncoding") }));
const r = await fetch("https://github.com/google/fonts/raw/main/ofl/pirataone/PirataOne-Regular.ttf");
if (!r.ok) throw new Error(`font download failed (${r.status})`);
const FONTS = {
  Helv: std("Helvetica"), HelvB: std("Helvetica-Bold"), HelvI: std("Helvetica-Oblique"),
  Times: std("Times-Roman"), TimesBI: std("Times-BoldItalic"), Cour: std("Courier"),
  Pirata: doc.addSimpleFont(new mupdf.Font("Pirata One", new Uint8Array(await r.arrayBuffer())), "Latin"),
};
const fontRes = dict(FONTS);

// Font metrics for laying out outlined labels and centring real text.
const METRIC = { Helv: new mupdf.Font("Helvetica"), HelvB: new mupdf.Font("Helvetica-Bold") };
const width = (f, s, size) => [...s].reduce((w, ch) => w + METRIC[f].advanceGlyph(METRIC[f].encodeCharacter(ch)), 0) * size;

/* ---------- vector-outline labels ---------- */

// Convert SVG path data (absolute M L H V C Q Z, as MuPDF writes glyphs) to PDF path operators,
// mapping each point through matrix m (glyph units -> SVG page space) and flipping to PDF y-up.
function pdfPath(d, m, H) {
  const tok = d.match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
  const P = (x, y) => `${(m[0] * x + m[2] * y + m[4]).toFixed(3)} ${(H - (m[1] * x + m[3] * y + m[5])).toFixed(3)}`;
  const out = [];
  let i = 0, cmd = null, cx = 0, cy = 0, sx = 0, sy = 0;
  const n = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    switch (cmd) {
      case "M": cx = sx = n(); cy = sy = n(); out.push(`${P(cx, cy)} m`); cmd = "L"; break;
      case "L": cx = n(); cy = n(); out.push(`${P(cx, cy)} l`); break;
      case "H": cx = n(); out.push(`${P(cx, cy)} l`); break;
      case "V": cy = n(); out.push(`${P(cx, cy)} l`); break;
      case "C": { const a = n(), b = n(), c = n(), e = n(); cx = n(); cy = n(); out.push(`${P(a, b)} ${P(c, e)} ${P(cx, cy)} c`); break; }
      case "Q": { const qx = n(), qy = n(), x = n(), y = n();
        out.push(`${P(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy))} ${P(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y))} ${P(x, y)} c`);
        cx = x; cy = y; break; }
      case "Z": case "z": out.push("h"); cx = sx; cy = sy; cmd = null; break;
      default: throw new Error(`unsupported path command ${cmd} in glyph data`);
    }
  }
  return out.join("\n");
}

// Text drawn as filled outlines at baseline (x, y) in PDF coordinates on a page of height H.
function outline(str, f, size, x, y, H, gray = 0) {
  const buf = new mupdf.Buffer(), w = new mupdf.DocumentWriter(buf, "svg", "text=path");
  const dev = w.beginPage([0, 0, 1000, H]);
  const t = new mupdf.Text();
  t.showString(METRIC[f], [size, 0, 0, -size, x, H - y], str);
  dev.fillText(t, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceGray, [0], 1);
  w.endPage(); w.close();
  const svg = buf.asString();
  const defs = new Map([...svg.matchAll(/<path id="([^"]+)" d="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const ops = [...svg.matchAll(/<use [^>]*xlink:href="#([^"]+)" transform="matrix\(([^)]+)\)"/g)]
    .map((u) => pdfPath(defs.get(u[1]), u[2].split(",").map(Number), H));
  return ops.length ? `q ${gray} g\n${ops.join("\n")}\nf Q\n` : "";
}

/* ---------- page helpers ---------- */

const K = 0.5523;
const circle = (cx, cy, rr) => `${cx + rr} ${cy} m ${cx + rr} ${cy + K * rr} ${cx + K * rr} ${cy + rr} ${cx} ${cy + rr} c ` +
  `${cx - K * rr} ${cy + rr} ${cx - rr} ${cy + K * rr} ${cx - rr} ${cy} c ${cx - rr} ${cy - K * rr} ${cx - K * rr} ${cy - rr} ${cx} ${cy - rr} c ` +
  `${cx + K * rr} ${cy - rr} ${cx + rr} ${cy - K * rr} ${cx + rr} ${cy} c h `;
const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);
const text = (f, size, x, y, s, extra = "") => `BT /${f} ${size} Tf ${extra}${x} ${y} Td (${esc(s)}) Tj ET\n`;
const MM = 72 / 25.4;

function header(page, H, W) {
  return outline(`PDF2SVG demo - page ${page.n} of 3: ${page.title}`, "HelvB", 15, 40, H - 42, H) +
    outline(page.sub, "Helv", 8.5, 40, H - 58, H, 0.35) +
    `0.8 G 0.5 w 40 ${H - 68} m ${W - 40} ${H - 68} l S 0 G 1 w\n`;
}
// A box: numbered title and a "You should see" line at the top; returns the content area.
function box(H, x, top, w, h, title, see) {
  return {
    ops: outline(title, "HelvB", 10, x, top - 12, H) + outline(see, "Helv", 7.5, x, top - 25, H, 0.35) +
      `0.88 G 0.5 w ${x} ${top - h} m ${x + w} ${top - h} l S 0 G 1 w\n`,
    x, y: top - h + 8, w, h: h - 42, cx: x + w / 2, cy: top - h + 8 + (h - 42) / 2,
  };
}

/* ---------- shared resources ---------- */

// 120 x 80 px photo-like image: colour field, dark disc, white grid (so cropping is easy to see).
const IW = 120, IH = 80, px = new Uint8Array(IW * IH * 3);
for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) {
  const disc = Math.hypot(x - 84, y - 32) < 18, grid = x % 20 === 0 || y % 20 === 0;
  px.set(disc ? [30, 30, 60] : grid ? [255, 255, 255] : [(x * 255 / (IW - 1)) | 0, (y * 255 / (IH - 1)) | 0, 160], (y * IW + x) * 3);
}
const photo = doc.addObject(doc.addStream(px, dict({ Type: name("XObject"), Subtype: name("Image"), Width: IW, Height: IH,
  ColorSpace: name("DeviceRGB"), BitsPerComponent: 8 })));
// "Scanned" note: a few lines of real text rendered to a low-resolution greyscale picture on
// paper-coloured background, like a phone scan.
let SW, SH, scan;
{
  const tmp = new mupdf.PDFDocument();
  const lines = ["Dear Sam,", "Thank you for the lovely gift!", "See you at the workshop", "on Saturday.  - Jo"];
  const content = "BT /F 13 Tf 8 80 Td 16 TL " + lines.map((l) => `(${l}) '`).join(" ") + " ET";
  const tres = tmp.newDictionary(), tfonts = tmp.newDictionary(), f = tmp.newDictionary();
  f.put("Type", tmp.newName("Font")); f.put("Subtype", tmp.newName("Type1")); f.put("BaseFont", tmp.newName("Times-Italic"));
  tfonts.put("F", tmp.addObject(f)); tres.put("Font", tfonts);
  tmp.insertPage(-1, tmp.addPage([0, 0, 220, 80], 0, tres, content));
  const pm = tmp.loadPage(0).toPixmap(mupdf.Matrix.scale(1.2, 1.2), mupdf.ColorSpace.DeviceGray, false);
  SW = pm.getWidth(); SH = pm.getHeight();
  const src = pm.getPixels(), n = pm.getNumberOfComponents();
  scan = new Uint8Array(SW * SH);
  for (let i = 0; i < SW * SH; i++) scan[i] = src[i * n] < 150 ? 25 : 238 - ((i * 7919) % 13); // ink threshold + paper grain
}
const scanImg = doc.addObject(doc.addStream(scan, dict({ Type: name("XObject"), Subtype: name("Image"), Width: SW, Height: SH,
  ColorSpace: name("DeviceGray"), BitsPerComponent: 8 })));
const half = doc.addObject(dict({ Type: name("ExtGState"), ca: 0.5, CA: 0.5 }));
const hiddenLayer = doc.addObject(dict({ Type: name("OCG"), Name: doc.newString("Hidden layer") }));
const pages = [];

/* ---------- page 1: text ---------- */
{
  const W = 595, H = 842;
  let c = header({ n: 1, title: "Text", sub: "Import this PDF directly, then again after converting it at pdf2svg.digitools.nz. Each box says what you should see." }, H, W);
  const cols = [40, 310], tops = [750, 580, 410, 240], bw = 245, bh = 160;
  const B = (i, title, see) => { const b = box(H, cols[i % 2], tops[Math.floor(i / 2)], bw, bh, title, see); c += b.ops; return b; };

  let b = B(0, "1. Everyday fonts", "Three lines: a plain font, a serif font and a typewriter font.");
  c += text("Helv", 16, b.x, b.y + 80, "Helvetica / Arial") + text("Times", 16, b.x, b.y + 50, "Times / Times New Roman") + text("Cour", 16, b.x, b.y + 20, "Courier");
  b = B(1, "2. Bold and italic", "Bold, slanted and bold-slanted text.");
  c += text("HelvB", 16, b.x, b.y + 80, "Bold heading") + text("HelvI", 16, b.x, b.y + 50, "Slanted (italic) text") + text("TimesBI", 16, b.x, b.y + 20, "Bold italic serif");
  b = B(2, "3. Decorative font inside the PDF", "This blackletter font, even if it isn't installed on your computer.");
  c += text("Pirata", 30, b.x, b.y + 40, "Happy Birthday");
  b = B(3, "4. Table", "Three columns that stay lined up.");
  [["Item", "Qty", "Price"], ["Birch plywood 3 mm", "12", "48.00"], ["Clear acrylic 5 mm", "4", "36.50"], ["Walnut veneer", "2", "19.90"]].forEach((row, k) => {
    const f = k ? "Helv" : "HelvB", y = b.y + 85 - k * 22;
    c += text(f, 11, b.x, y, row[0]) + text(f, 11, b.x + 150, y, row[1]) + text(f, 11, b.x + 195, y, row[2]);
  });
  b = B(4, "5. Text at an angle", "One line of text, turned 20 degrees.");
  c += text("Helv", 16, 0, 0, "Turned 20 degrees", `0.9397 0.342 -0.342 0.9397 ${b.x + 20} ${b.y + 20} Tm `).replace(" 0 0 Td", "");
  b = B(5, "6. Small print", "Small text that is still sharp and readable.");
  ["Small print, 7 pt: The quick brown fox jumps over the lazy dog.", "Care instructions: wipe with a damp cloth. Do not soak.",
    "Made from FSC-certified birch plywood. Laser cut in New Zealand."].forEach((s, k) => { c += text("Helv", 7, b.x, b.y + 80 - k * 11, s); });
  b = B(6, "7. Name tag", "A name centred in a rounded frame.");
  {
    const fw = 200, fh = 60, x0 = b.cx - fw / 2, y0 = b.cy - fh / 2, rr = 12, k = K * rr;
    c += `1.5 w ${x0 + rr} ${y0} m ${x0 + fw - rr} ${y0} l ${x0 + fw - rr + k} ${y0} ${x0 + fw} ${y0 + rr - k} ${x0 + fw} ${y0 + rr} c ` +
      `${x0 + fw} ${y0 + fh - rr} l ${x0 + fw} ${y0 + fh - rr + k} ${x0 + fw - rr + k} ${y0 + fh} ${x0 + fw - rr} ${y0 + fh} c ` +
      `${x0 + rr} ${y0 + fh} l ${x0 + rr - k} ${y0 + fh} ${x0} ${y0 + fh - rr + k} ${x0} ${y0 + fh - rr} c ${x0} ${y0 + rr} l ` +
      `${x0} ${y0 + rr - k} ${x0 + rr - k} ${y0} ${x0 + rr} ${y0} c h S 1 w\n`;
    c += text("HelvB", 22, b.cx - width("HelvB", "Alex Taylor", 22) / 2, b.cy - 8, "Alex Taylor");
  }
  b = B(7, "8. Mixed styles in one line", "Plain, bold and slanted words in the same line.");
  c += `BT /Helv 14 Tf ${b.x} ${b.y + 50} Td (Plain words, ) Tj /HelvB 14 Tf (bold words, ) Tj /HelvI 14 Tf (slanted words.) Tj ET\n`;

  pages.push({ W, H, c, res: dict({ Font: fontRes }) });
}

/* ---------- page 2: graphics ---------- */
{
  const W = 595, H = 842;
  let c = header({ n: 2, title: "Graphics", sub: "Photos, fades, dashed lines, cropped artwork, colours and layers. Each box says what you should see." }, H, W);
  const cols = [40, 310], tops = [750, 610, 470, 330, 190], bw = 245, bh = 132;
  const B = (i, title, see) => { const b = box(H, cols[i % 2], tops[Math.floor(i / 2)], bw, bh, title, see); c += b.ops; return b; };
  const img = (x, y, w, h) => `q ${w} 0 0 ${h} ${x} ${y} cm /Photo Do Q\n`;

  let b = B(0, "1. Photo", "A colour photo with a dark spot and a white grid.");
  c += img(b.x, b.y, 135, 90);
  b = B(1, "2. Colour fade", "A smooth fade from blue to yellow.");
  const fadeX = b.x;
  c += `q ${b.x} ${b.y + 10} 240 70 re W n /Fade sh Q\n`;
  b = B(2, "3. Dashed lines", "Two lines made of separate dashes and dots.");
  c += `1.5 w [8 5] 0 d ${b.x} ${b.y + 65} m ${b.x + 240} ${b.y + 65} l S [2 4] 0 d 1 J ${b.x} ${b.y + 30} m ${b.x + 240} ${b.y + 30} l S [] 0 d 0 J 1 w\n`;
  b = B(3, "4. Artwork cropped to a circle", "Grid lines only inside the red circle.");
  c += `q ${circle(b.cx, b.cy, 40)}W n 0.8 w `;
  for (let k = 0; k <= 12; k++) c += `${b.cx - 60 + k * 10} ${b.cy - 45} m ${b.cx - 60 + k * 10} ${b.cy + 45} l `;
  for (let k = 0; k <= 9; k++) c += `${b.cx - 60} ${b.cy - 45 + k * 10} m ${b.cx + 60} ${b.cy - 45 + k * 10} l `;
  c += `S Q 1 0 0 RG 1.5 w ${circle(b.cx, b.cy, 40)}S 0 G 1 w\n`;
  b = B(4, "5. Photo in a frame", "The photo shows only inside the circle and the ring.");
  c += `q ${circle(b.x + 50, b.cy, 42)}W n ${img(b.x + 5, b.cy - 45, 135, 90)}Q\n`;
  c += `q ${circle(b.x + 180, b.cy, 42)}${circle(b.x + 180, b.cy, 20)}W* n ${img(b.x + 115, b.cy - 45, 135, 90)}Q\n`;
  b = B(5, "6. Colours", "Red, green, blue and black lines: one layer each in your software.");
  [["1 0 0", 75], ["0 0.6 0", 55], ["0 0 1", 35], ["0 0 0", 15]].forEach(([rgb, dy]) => { c += `${rgb} RG 2 w ${b.x} ${b.y + dy} m ${b.x + 240} ${b.y + dy} l S\n`; });
  c += "0 G 1 w\n";
  b = B(6, "7. Shapes with holes", "A solid ring and a frame: the holes stay empty.");
  c += `${circle(b.x + 55, b.cy, 42)}${circle(b.x + 55, b.cy, 22)}f* ${b.x + 130} ${b.cy - 42} 110 84 re ${b.x + 150} ${b.cy - 22} 70 44 re f*\n`;
  b = B(8, "9. A comment on the PDF", "A red box: a comment (annotation) added in a PDF viewer.");
  const commentRect = [b.x + 40, H - (b.y + 80), b.x + 200, H - (b.y + 10)]; // annotation rects are top-down
  b = B(7, "8. Hidden layer", "Only the circle. A cross is on a hidden layer and should not appear.");
  c += `2 w ${circle(b.cx, b.cy, 35)}S /OC /Hid BDC 1 0 0 RG 6 w ${b.cx - 50} ${b.cy - 40} m ${b.cx + 50} ${b.cy + 40} l ${b.cx - 50} ${b.cy + 40} m ${b.cx + 50} ${b.cy - 40} l S EMC 0 G 1 w\n`;
  b = B(9, "10. Running off the page", "The blue shape stops at the bottom edge of the page.");
  c += `0 0 1 RG 8 w ${b.x + 40} ${b.y + 70} m ${b.x + 40} -60 l S ${b.x + 40} ${b.y + 70} m ${b.x + 160} ${b.y + 70} l S 0 G 1 w\n`;

  const shading = doc.addObject(dict({ ShadingType: 2, ColorSpace: name("DeviceRGB"), Extend: doc.newArray(), Coords: doc.newArray(),
    Function: dict({ FunctionType: 2, Domain: doc.newArray(), C0: doc.newArray(), C1: doc.newArray(), N: 1 }) }));
  {
    const s = shading.resolve(), fx = fadeX, ff = s.get("Function");
    for (const v of [true, true]) s.get("Extend").push(v);
    for (const v of [fx, 0, fx + 240, 0]) s.get("Coords").push(v);
    for (const v of [0, 1]) ff.get("Domain").push(v);
    for (const v of [0.1, 0.3, 0.9]) ff.get("C0").push(v);
    for (const v of [1, 0.85, 0.1]) ff.get("C1").push(v);
  }
  pages.push({ W, H, c, commentRect, res: dict({ Font: fontRes, XObject: dict({ Photo: photo }), Shading: dict({ Fade: shading }), Properties: dict({ Hid: hiddenLayer }) }) });
}

/* ---------- page 3: size, pages, limitations ---------- */
{
  const W = 792, H = 612;
  let c = header({ n: 3, title: "Size, pages and known limitations", sub: "This page is US Letter landscape. Converted, all three pages end up in one file, page 1 at the top." }, H, W);
  const cols = [40, 290, 540], tops = [530, 300], bw = 225, bh = 215;
  const B = (i, title, see) => { const b = box(H, cols[i % 3], tops[Math.floor(i / 3)], bw, bh, title, see); c += b.ops; return b; };

  // Top row: a double-width box for the 100 mm ruler, then the scan.
  let b = box(H, cols[0], tops[0], bw * 2 + 25, bh, "1. True size", "Measure it: 100 x 50 mm, with a tick every 10 mm.");
  c += b.ops;
  {
    const x0 = b.x + 5, y0 = b.y + 18, w = 100 * MM, h = 50 * MM;
    c += `0.8 w ${x0} ${y0} ${w} ${h} re S 0.5 w `;
    for (let k = 1; k < 10; k++) c += `${x0 + k * 10 * MM} ${y0} m ${x0 + k * 10 * MM} ${y0 + 6} l `;
    for (let k = 1; k < 5; k++) c += `${x0} ${y0 + k * 10 * MM} m ${x0 + 6} ${y0 + k * 10 * MM} l `;
    c += "S 1 w\n" + outline("100 mm", "Helv", 8, x0 + w / 2 - 12, y0 - 12, H, 0.35) + outline("50 mm", "Helv", 8, x0 + w + 4, y0 + h / 2 - 3, H, 0.35);
  }
  b = B(2, "2. A scanned note", "A scan stays a picture; it isn't traced into lines.");
  c += `q 200 0 0 ${(200 * SH) / SW} ${b.x + 10} ${b.y + 40} cm /Scan Do Q\n`;
  b = B(3, "3. Known limitation: thick lines", "Only the centre of a line is kept, not its thickness.");
  c += `0.6 0 0 RG 10 w ${b.x + 40} ${b.y + 30} 140 90 re S 0 G 1 w\n`;
  b = B(4, "4. Known limitation: see-through", "See-through shapes come in solid.");
  c += `1 0 0 rg ${b.x + 30} ${b.y + 40} 100 80 re f q /Half gs 0 0 1 rg ${b.x + 85} ${b.y + 15} 100 80 re f Q 0 g\n`;
  b = B(5, "5. Known limitation: editable text", "With text outlines off, italic may come in upright.");
  c += text("HelvI", 18, b.x + 10, b.y + 80, "Slanted text") + text("Helv", 18, b.x + 10, b.y + 40, "Upright text");
  c += outline("Keep 'Convert text to outlines' on for an exact match.", "Helv", 7, b.x + 10, b.y + 12, H, 0.35);

  pages.push({ W, H, c, res: dict({ Font: fontRes, XObject: dict({ Scan: scanImg }), ExtGState: dict({ Half: half }) }) });
}

/* ---------- assemble ---------- */

for (const p of pages) doc.insertPage(-1, doc.addPage([0, 0, p.W, p.H], 0, p.res, p.c));

// Hidden layer: listed in the catalog and switched off by default.
{
  const ocgs = doc.newArray(); ocgs.push(hiddenLayer);
  const off = doc.newArray(); off.push(hiddenLayer);
  doc.getTrailer().get("Root").put("OCProperties", dict({ OCGs: ocgs, D: dict({ OFF: off, Order: ocgs }) }));
}
// Comment (annotation) on page 2.
{
  const page = doc.loadPage(1);
  const a = page.createAnnotation("Square");
  a.setRect(pages[1].commentRect);
  a.setColor([1, 0, 0]);
  a.setBorderWidth(2);
  a.setContents("A comment added in a PDF viewer");
  a.update();
}

fs.mkdirSync(new URL("../public/demo/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("../public/demo/pdf2svg-demo.pdf", import.meta.url), doc.saveToBuffer("compress,garbage").asUint8Array());
console.log("wrote public/demo/pdf2svg-demo.pdf");
