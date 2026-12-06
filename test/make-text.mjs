// Writes test/text.pdf: a 6-page PDF of the ways text can be drawn and stored in a PDF, to convert
// with different options and compare side by side. Each box says what it contains.
// Page 1: features.pdf's text page, copied in. Page 2: text as paint and geometry. Page 3: typography
// (made by Edge, which shapes text). Page 4: languages and Unicode (Edge). Page 5: how the text is
// stored. Page 6: comments and form fields. Pages 2, 5 and 6 are written by hand, like features.pdf.
// Fonts: SIL Open Font License fonts from google/fonts and Font Awesome Free, downloaded once into
// test/.font-cache (git-ignored). Needs the mupdf and puppeteer-core devDependencies, and Edge.
// A real digital signature can't be made here: see the note in box 59.
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import * as mupdf from "mupdf";
import puppeteer from "puppeteer-core";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, ".font-cache");
const GF = "https://github.com/google/fonts/raw/main/ofl/";
const FONT_FILES = {
  "EBGaramond.ttf": GF + "ebgaramond/EBGaramond%5Bwght%5D.ttf",
  "GreatVibes.ttf": GF + "greatvibes/GreatVibes-Regular.ttf",
  "NotoSans.ttf": GF + "notosans/NotoSans%5Bwdth,wght%5D.ttf",
  "NotoNaskhArabic.ttf": GF + "notonaskharabic/NotoNaskhArabic%5Bwght%5D.ttf",
  "NotoSansHebrew.ttf": GF + "notosanshebrew/NotoSansHebrew%5Bwdth,wght%5D.ttf",
  "NotoSansDevanagari.ttf": GF + "notosansdevanagari/NotoSansDevanagari%5Bwdth,wght%5D.ttf",
  "NotoSansThai.ttf": GF + "notosansthai/NotoSansThai%5Bwdth,wght%5D.ttf",
  "NotoSansJP.ttf": GF + "notosansjp/NotoSansJP%5Bwght%5D.ttf",
  "NotoSansKR.ttf": GF + "notosanskr/NotoSansKR%5Bwght%5D.ttf",
  "NotoSansSC.ttf": GF + "notosanssc/NotoSansSC%5Bwght%5D.ttf",
  "NotoColorEmoji.ttf": GF + "notocoloremoji/NotoColorEmoji-Regular.ttf",
  "fa-solid-900.ttf": "https://github.com/FortAwesome/Font-Awesome/raw/6.x/webfonts/fa-solid-900.ttf",
};
fs.mkdirSync(CACHE, { recursive: true });
for (const [file, url] of Object.entries(FONT_FILES)) {
  const to = path.join(CACHE, file);
  if (fs.existsSync(to) && fs.statSync(to).size) continue;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`font download failed: ${file} (${r.status})`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}
const fontData = (file) => fs.readFileSync(path.join(CACHE, file));
const noto = new mupdf.Font("Noto Sans", fontData("NotoSans.ttf"));
const garamond = new mupdf.Font("EB Garamond", fontData("EBGaramond.ttf"));
const japanese = new mupdf.Font("Noto Sans JP", fontData("NotoSansJP.ttf"));

/* ---------- Pages 2, 5 and 6: written by hand ---------- */

const objs = [];
const add = (s) => (objs.push(s), objs.length);
const ref = (id) => `${id} 0 R`;
const stream = (dict, data) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);
const f2 = (n) => +n.toFixed(2);
// Text in an embedded font (Identity-H): each glyph as a 2-byte glyph number. Widths in points.
const hex = (font, s) => "<" + [...s].map((ch) => font.encodeCharacter(ch).toString(16).padStart(4, "0")).join("") + ">";
const width = (font, s, size) => [...s].reduce((w, ch) => w + font.advanceGlyph(font.encodeCharacter(ch)), 0) * size;

const helv = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
const helvB = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
const symbol = add("<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>");
const dingbats = add("<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats >>");

// A 5 x 7 pixel font drawn by the PDF itself (Type 3): each glyph is a set of filled squares.
const PIXELS = {
  space: [], L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"], A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"], E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"], P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"], X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  one: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"], two: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  three: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
};
const CODES = { space: 32, one: 49, two: 50, three: 51, A: 65, E: 69, I: 73, L: 76, P: 80, R: 82, S: 83, X: 88 };
const procs = Object.entries(PIXELS).map(([name, rows]) => {
  let d = "600 0 0 0 500 700 d1\n";
  rows.forEach((row, r) => [...row].forEach((on, col) => { if (on === "1") d += `${col * 100} ${(6 - r) * 100} 100 100 re\n`; }));
  return `/${name} ${ref(add(stream("", d + "f")))}`;
});
const widths3 = Array.from({ length: 88 - 32 + 1 }, (_, i) => (Object.values(CODES).includes(32 + i) ? 600 : 0));
const pixelFont = add(`<< /Type /Font /Subtype /Type3 /FontBBox [0 0 500 700] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << ${procs.join(" ")} >>
  /Encoding << /Type /Encoding /Differences [32 /space 49 /one /two /three 65 /A 69 /E 73 /I 76 /L 80 /P 82 /R /S 88 /X] >>
  /FirstChar 32 /LastChar 88 /Widths [${widths3.join(" ")}] /Resources << >> >>`);

// The photo from features.pdf (384 x 256, a colour field with a dark disc).
const IW = 384, IH = 256;
let px = "";
for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) {
  const d = Math.hypot(x - 240, y - 120) < 64;
  px += String.fromCharCode(d ? 30 : (x * 255 / (IW - 1)) | 0, d ? 30 : (y * 255 / (IH - 1)) | 0, d ? 60 : 160);
}
const image = add(stream(`/Type /XObject /Subtype /Image /Width ${IW} /Height ${IH} /ColorSpace /DeviceRGB /BitsPerComponent 8`, px));
const fade = (x0, x1) => `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [${x0} 0 ${x1} 0] /Extend [true true]
  /Function << /FunctionType 2 /Domain [0 1] /C0 [0.1 0.3 0.9] /C1 [1 0.5 0] /N 1 >> >>`;

// Resources shared by the hand-written pages. Embedded fonts (/N1 … /J2) are added with MuPDF at
// the end; the rest are filled in as the boxes need them.
const fonts = { F1: helv, F2: helvB, F3: symbol, F4: dingbats, T3: pixelFont };
const xobjects = { Im1: image }, shadings = {}, patterns = {}, states = {}, props = {};
const named = (table, prefix, id) => { const k = prefix + (Object.keys(table).length + 1); table[k] = id; return k; };

const COL = [40, 320], ROW = [620, 480, 340, 200, 60];
const box = (i) => [COL[i % 2], ROW[Math.floor(i / 2)]];
const BLACK = "0 0 0", BLUE = "0 0 1", RED = "1 0 0", GREEN = "0 0.878 0", ORANGE = "1 0.502 0";
const PANEL = "0.706 0.706 0.706", GREY = "0.502 0.502 0.502";
let c = "";
const header = (title, ...lines) => {
  c += `0 g BT /F2 14 Tf 40 800 Td (${esc(title)}) Tj ET\n`;
  lines.forEach((l, i) => { c += `${GREY} rg BT /F1 8 Tf 40 ${788 - i * 10} Td (${esc(l)}) Tj ET 0 g\n`; });
};
const label = (x, y, title, l1, l2 = "") => {
  c += `0 g BT /F2 11 Tf ${x} ${y + 118} Td (${esc(title)}) Tj ET\n`;
  c += `${GREY} rg BT /F1 8 Tf ${x} ${y + 107} Td (${esc(l1)}) Tj ET\n`;
  if (l2) c += `BT /F1 8 Tf ${x} ${y + 97} Td (${esc(l2)}) Tj ET\n`;
  c += "0 g\n";
};
const small = (x, y, s) => { c += `${GREY} rg BT /F1 7 Tf ${x} ${y} Td (${esc(s)}) Tj ET 0 g\n`; };
const t = (fnt, size, x, y, s, extra = "") => { c += `BT /${fnt} ${size} Tf ${extra} ${x} ${y} Td (${esc(s)}) Tj ET\n`; };
const n = (size, x, y, s, extra = "") => { c += `BT /N1 ${size} Tf ${extra} ${x} ${y} Td ${hex(noto, s)} Tj ET\n`; };
const circle = (cx, cy, r) => {
  const k = 0.5523 * r;
  return `${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c ` +
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c ` +
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c h `;
};
const photo = (w, h, x, y) => { c += `q ${w} 0 0 ${h} ${x} ${y} cm /Im1 Do Q\n`; };
const pages = [];
const endPage = (annots = []) => { pages.push({ contents: add(stream("", c)), annots }); c = ""; };

// ===== Page 2: text as paint and geometry =====
header("Page 2: text as paint and geometry", "Text used as a shape, a window or a paint: compare Keep text editable off and on.",
  "With text editable, some of these can only come in as shapes; the result says why.");

// Each letter placed and turned on its own, as design apps write text on a path.
{ const [x, y] = box(0);
  label(x, y, "11. Text on a curve", "Each letter is placed and turned on its own, along an arc and a", "wave, as design apps write text on a path.");
  const s = "TEXT ON A CURVE", size = 12, R = 60, cx = x + 66, cy = y + 4;
  let a = Math.PI / 2 + width(noto, s, size) / R / 2;
  for (const ch of s) {
    const r = a - Math.PI / 2;
    c += `BT /N1 ${size} Tf ${f2(Math.cos(r))} ${f2(Math.sin(r))} ${f2(-Math.sin(r))} ${f2(Math.cos(r))} ${f2(cx + R * Math.cos(a))} ${f2(cy + R * Math.sin(a))} Tm ${hex(noto, ch)} Tj ET\n`;
    a -= width(noto, ch, size) / R;
  }
  let wx = x + 140;
  for (const ch of "Wavy baseline") {
    const wy = y + 34 + 9 * Math.sin((wx - x - 140) / 13), r = Math.atan(9 / 13 * Math.cos((wx - x - 140) / 13));
    c += `BT /N1 11 Tf ${f2(Math.cos(r))} ${f2(Math.sin(r))} ${f2(-Math.sin(r))} ${f2(Math.cos(r))} ${f2(wx)} ${f2(wy)} Tm ${hex(noto, ch)} Tj ET\n`;
    wx += width(noto, ch, 11) * Math.cos(r);
  } }

// Render mode 7: the letters are a clip, nothing is painted by the text itself.
{ const [x, y] = box(1);
  label(x, y, "12. Text as a window into a photo", "The letters only cut a window (render mode 7): what shows is the", "photo inside them. There is no painted text.");
  c += `q BT 7 Tr /F2 50 Tf ${x + 2} ${y + 18} Td (PHOTO) Tj ET 240 0 0 85 ${x} ${y} cm /Im1 Do Q\n`; }

// The same, with a colour fade; and letters filled with a fade pattern (pattern space is the page's).
{ const [x, y] = box(2);
  label(x, y, "13. Text filled with a colour fade", "Top: the letters cut a window into a fade. Bottom: the letters are", "painted with a fade pattern. Both look the same.");
  const sh = named(shadings, "Sh", add(fade(x, x + 200)));
  c += `q BT 7 Tr /F2 34 Tf ${x} ${y + 50} Td (WINDOW) Tj ET /${sh} sh Q\n`;
  const pat = named(patterns, "P", add(`<< /Type /Pattern /PatternType 2 /Shading ${fade(x, x + 200)} >>`));
  c += `q /Pattern cs /${pat} scn BT /F2 34 Tf ${x} ${y + 8} Td (PATTERN) Tj ET Q\n`; }

// A tiling pattern (diagonal stripes) as the fill, and as the outline.
{ const [x, y] = box(3);
  label(x, y, "14. Text filled with a repeating pattern", "Top: stripes fill the letters. Bottom: only the outline, drawn with", "the stripes. The pattern repeats; it isn't a picture.");
  const pat = named(patterns, "P", add(stream("/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 6 6] /XStep 6 /YStep 6 /Resources << >>",
    `${RED} RG 1.5 w 0 0 m 6 6 l S -3 3 m 3 9 l S 3 -3 m 9 3 l S`)));
  c += `q /Pattern cs /${pat} scn BT /F2 36 Tf ${x} ${y + 48} Td (STRIPES) Tj ET Q\n`;
  c += `q /Pattern CS /${pat} SCN 1.2 w BT 1 Tr /F2 30 Tf ${x} ${y + 8} Td (OUTLINE) Tj ET Q\n`; }

// Text partly outside a clipping path: the PDF holds all of it, but only the inside shows.
{ const [x, y] = box(4);
  label(x, y, "15. Text partly hidden by a clip", "Only the part inside the box or circle shows; the rest is in the PDF", "but hidden. The dashed lines show the clips (not part of them).");
  c += `q ${x + 10} ${y + 46} 120 30 re W n BT /F2 24 Tf ${x - 6} ${y + 52} Td (Cut off at both ends) Tj ET Q\n`;
  c += `q ${GREY} RG 0.5 w [2 2] 0 d ${x + 10} ${y + 46} 120 30 re S Q\n`;
  c += `q ${circle(x + 190, y + 40, 34)} W n ${BLUE} rg BT /F2 15 Tf ${x + 150} ${y + 35} Td (Circle clip) Tj ET Q\n`;
  c += `q ${GREY} RG 0.5 w [2 2] 0 d ${circle(x + 190, y + 40, 34)} S Q\n`; }

// See-through text: half transparent, a blend mode, and a soft mask that fades it out.
{ const [x, y] = box(5);
  label(x, y, "16. See-through text", "Half see-through over a panel, Multiply over the photo, and a soft", "mask that fades the text out from left to right.");
  const half = named(states, "GS", add("<< /Type /ExtGState /ca 0.5 /CA 0.5 >>"));
  const mult = named(states, "GS", add("<< /Type /ExtGState /BM /Multiply >>"));
  c += `${PANEL} rg ${x} ${y + 58} 118 24 re f 0 g q /${half} gs BT /F2 13 Tf ${x + 4} ${y + 65} Td (Half see-through) Tj ET Q\n`;
  photo(105, 40, x + 130, y + 45);
  c += `q /${mult} gs ${RED} rg BT /F2 20 Tf ${x + 134} ${y + 58} Td (Multiply) Tj ET Q\n`;
  const mask = add(stream(`/Type /XObject /Subtype /Form /BBox [${x} ${y} ${x + 240} ${y + 40}] /Group << /S /Transparency /CS /DeviceGray >> /Resources << /Shading << /S1 << /ShadingType 2 /ColorSpace /DeviceGray /Coords [${x} 0 ${x + 200} 0] /Function << /FunctionType 2 /Domain [0 1] /C0 [1] /C1 [0] /N 1 >> >> >> >>`, "/S1 sh"));
  const soft = named(states, "GS", add(`<< /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G ${ref(mask)} >> >>`));
  c += `q /${soft} gs ${BLUE} rg BT /F2 24 Tf ${x} ${y + 10} Td (Fading out text) Tj ET Q\n`; }

// PDF text has no underline: it is a line drawn with the text, or a review mark (an annotation).
const markups = [];
{ const [x, y] = box(6);
  label(x, y, "17. Underline, strikethrough, overline", "PDF text has no underline setting: the first three are lines drawn", "with the text; the last line has review marks (comments) on it.");
  const line = (y0, w, lw) => { c += `${lw} w ${x} ${f2(y0)} m ${f2(x + w)} ${f2(y0)} l S\n`; };
  n(13, x, y + 68, "Underlined text"); line(y + 66, width(noto, "Underlined text", 13), 0.8);
  n(13, x + 125, y + 68, "Struck through"); c += `q 1 0 0 1 125 0 cm `; line(y + 72.5, width(noto, "Struck through", 13), 0.8); c += "Q\n";
  n(13, x, y + 42, "Overlined text"); line(y + 55, width(noto, "Overlined text", 13), 0.8);
  // review marks on words of one line: highlight, underline and strike out
  const words = ["Highlighted", "underlined", "struck"], size = 12, gap = width(noto, " ", size);
  let wx = x, yy = y + 12;
  words.forEach((w, i) => {
    n(size, wx, yy, w);
    const ww = width(noto, w, size);
    markups.push({ sub: ["Highlight", "Underline", "StrikeOut"][i], rect: [wx, yy - 3, wx + ww, yy + 11] });
    wx += ww + gap;
  }); }

// Kerning and positions set glyph by glyph (TJ), letters raised and lowered inside a word, overlaps.
{ const [x, y] = box(7);
  label(x, y, "18. Kerning and letters placed one by one", "Pairs moved closer (AV, To), letters raised and lowered inside a", "word, and letters pushed into each other. Reflow ON keeps or drops these.");
  const tj = (s, adj) => [...s].map((ch, i) => hex(noto, ch) + (i < s.length - 1 ? ` ${adj(i)} ` : "")).join("");
  const KERN = { AV: 90, VA: 90, To: 110, Wa: 70, AT: 60, TA: 60 };
  const k = "AVATAR To Wave";
  c += `BT /N1 20 Tf ${x} ${y + 62} Td [${tj(k, (i) => KERN[k[i] + k[i + 1]] ?? 0)}] TJ ET\n`;
  c += `BT /N1 18 Tf ${x} ${y + 34} Td `;
  [..."Bouncing"].forEach((ch, i) => { c += `${[0, 4, -3, 5, -2, 3, -4, 2][i]} Ts ${hex(noto, ch)} Tj `; });
  c += "0 Ts ET\n";
  c += `BT /N1 20 Tf ${x} ${y + 6} Td [${tj("OVERLAP", () => 150)}] TJ ET\n`; }

// Slant (shear) and warps; design apps usually turn real warps into shapes, here letter by letter.
{ const [x, y] = box(8);
  label(x, y, "19. Slanted and warped text", "Slanted forward and back (one shear each), and a bulge and a", "perspective made by sizing each letter on its own.");
  c += `BT /N1 16 Tf 1 0 0.27 1 ${x} ${y + 64} Tm ${hex(noto, "Slanted forward")} Tj ET\n`;
  c += `BT /N1 16 Tf 1 0 -0.27 1 ${x + 130} ${y + 64} Tm ${hex(noto, "Slanted back")} Tj ET\n`;
  let wx = x;
  [..."BULGE"].forEach((ch, i) => {
    const size = 14 + 14 * Math.sin(Math.PI * (i + 0.5) / 5);
    c += `BT /N1 ${f2(size)} Tf ${f2(wx)} ${f2(y + 26 - size * 0.36)} Td ${hex(noto, ch)} Tj ET\n`;
    wx += width(noto, ch, size);
  });
  wx = x + 110;
  [..."PERSPECTIVE"].forEach((ch, i) => {
    const size = 26 - i * 1.6;
    c += `BT /N1 ${f2(size)} Tf 1 0 0 1 ${f2(wx)} ${f2(y + 26 - size * 0.36)} Tm ${hex(noto, ch)} Tj ET\n`;
    wx += width(noto, ch, size);
  }); }

// Effects: a hard shadow (a copy), a soft shadow (a blurred picture), a glow (wide see-through
// outlines) and an extrusion (stacked copies).
const shadowBox = { w: 120, h: 30 };
{ const [x, y] = box(9);
  label(x, y, "20. Shadows, glow and 3D", "A shadow copy, a soft shadow (a blurred picture under the text), a", "glow (wide see-through outlines) and 3D made of stacked copies.");
  c += `${GREY} rg BT /F2 18 Tf ${x + 2} ${y + 60} Td (Drop shadow) Tj ET 0 g BT /F2 18 Tf ${x} ${y + 62} Td (Drop shadow) Tj ET\n`;
  xobjects.Im9 = 0; // the soft shadow picture, made below
  c += `q ${shadowBox.w} 0 0 ${shadowBox.h} ${x + 125} ${y + 49} cm /Im9 Do Q 0 g BT /F2 18 Tf ${x + 131} ${y + 62} Td (Soft shadow) Tj ET\n`;
  const glow = named(states, "GS", add("<< /Type /ExtGState /CA 0.25 /ca 0.25 >>"));
  c += `q /${glow} gs ${ORANGE} RG 1 j 8 w BT 1 Tr /F2 24 Tf ${x + 6} ${y + 14} Td (Glow) Tj ET 4 w BT 1 Tr /F2 24 Tf ${x + 6} ${y + 14} Td (Glow) Tj ET Q\n`;
  c += `BT 0 Tr /F2 24 Tf ${x + 6} ${y + 14} Td (Glow) Tj ET\n`;
  for (let i = 8; i > 0; i--) c += `0.3 0.3 0.3 rg BT /F2 28 Tf ${f2(x + 130 + i * 0.8)} ${f2(y + 10 - i * 0.8)} Td (3D text) Tj ET\n`;
  c += `${ORANGE} rg 0 G 0.5 w BT 2 Tr /F2 28 Tf ${x + 130} ${y + 10} Td (3D text) Tj ET 0 Tr 0 g\n`; }
const markupAnnots = markups.map(({ sub, rect: [x0, y0, x1, y1] }) => {
  const colour = { Highlight: "1 1 0", Underline: "0 0 1", StrikeOut: "1 0 0" }[sub];
  const w = f2(x1 - x0), h = f2(y1 - y0);
  const draw = sub === "Highlight" ? `/GS0 gs ${colour} rg 0 0 ${w} ${h} re f` : `${colour} RG 1 w 0 ${sub === "Underline" ? 1 : f2(h * 0.45)} m ${w} ${sub === "Underline" ? 1 : f2(h * 0.45)} l S`;
  const ap = add(stream(`/Type /XObject /Subtype /Form /BBox [0 0 ${w} ${h}] /Matrix [1 0 0 1 0 0] /Resources << /ExtGState << /GS0 << /BM /Multiply >> >> >>`, draw));
  return add(`<< /Type /Annot /Subtype /${sub} /Rect [${f2(x0)} ${f2(y0)} ${f2(x1)} ${f2(y1)}] /QuadPoints [${f2(x0)} ${f2(y1)} ${f2(x1)} ${f2(y1)} ${f2(x0)} ${f2(y0)} ${f2(x1)} ${f2(y0)}] /C [${colour}] /Contents (${sub}) /F 4 /AP << /N ${ref(ap)} >> >>`);
});
endPage(markupAnnots);

// ===== Page 5: how the text is stored =====
header("Page 5: how the text is stored", "Text can look right and still be stored oddly: the letters drawn and the letters a program reads",
  "(copy, search, editable text) can differ. Compare what shows with what comes in as editable text.");

// A font whose text map (ToUnicode) is wrong: it shows LASER, but programs read WRONG.
{ const [x, y] = box(0);
  label(x, y, "41. Text that reads differently from how it looks", "The letters show LASER, but the PDF's text map says WRONG. Editable", "ON shows which one the converter trusts. Copy it in a PDF viewer.");
  c += `BT /N2 34 Tf ${x} ${y + 40} Td ${hex(noto, "LASER")} Tj ET\n`;
  small(x, y + 22, "The text map is a list from each letter shape to the letter it means."); }

// A font without a text map: the shapes show, but programs can't tell which letters they are.
{ const [x, y] = box(1);
  label(x, y, "42. Text with no text map", "An embedded font numbered by shape, without a list of which letter", "each shape is: programs can't read it, and editable text can't work.");
  c += `BT /N3 26 Tf ${x} ${y + 40} Td ${hex(noto, "No text map")} Tj ET\n`; }

// Replacement text (ActualText): a ligature, a word broken over two lines, and a drawn logo.
{ const [x, y] = box(2);
  label(x, y, "43. Replacement text (ActualText)", "A ligature read as 'office', a word split over two lines read as one,", "and a drawn star read as the word Star. Only programs see these words.");
  c += `/Span << /ActualText (office) >> BDC BT /G1 24 Tf ${x} ${y + 58} Td ${hex(garamond, "o")}Tj ${hex(garamond, "f")} Tj <${garamond.encodeCharacter(0xFB01).toString(16).padStart(4, "0")}> Tj ${hex(garamond, "ce")} Tj ET EMC\n`;
  c += `/Span << /ActualText (lasercutter) >> BDC BT /N1 14 Tf ${x} ${y + 34} Td ${hex(noto, "laser-")} Tj 0 -16 Td ${hex(noto, "cutter")} Tj ET EMC\n`;
  const star = (cx, cy, R) => Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? R * 0.42 : R, a = Math.PI / 2 + i * Math.PI / 5; return `${f2(cx + r * Math.cos(a))} ${f2(cy + r * Math.sin(a))} ${i ? "l" : "m"}`; }).join(" ") + " h";
  c += `/Span << /ActualText (Star) >> BDC ${ORANGE} rg ${star(x + 170, y + 40, 28)} f 0 g EMC\n`; }

// A Type 3 font: each letter is a little drawing inside the PDF.
{ const [x, y] = box(3);
  label(x, y, "44. Letters drawn by the PDF (Type 3 font)", "Each letter is a small drawing stored in the PDF, as some older apps", "and TeX write. There is no font file to install.");
  c += `BT /T3 26 Tf ${x} ${y + 48} Td (LASER 123) Tj ET\n`;
  c += `${RED} rg BT /T3 18 Tf ${x} ${y + 14} Td (PIXELS) Tj ET 0 g\n`; }

// The two standard symbol fonts: their own letter codes, not embedded.
{ const [x, y] = box(4);
  label(x, y, "45. Symbol and Dingbats (standard PDF fonts)", "Greek letters, maths signs and pictograms in the two symbol fonts every", "PDF reader has. Each code means a symbol, not a letter.");
  c += `BT /F3 20 Tf ${x} ${y + 56} Td (abgdlpS \\245 \\261 \\270 \\326) Tj ET\n`;
  c += `BT /F4 22 Tf ${x} ${y + 18} Td (3 4 7 8 H n l \\244 \\250) Tj ET\n`; }

// A reusable drawing (Form XObject) holding text, placed three times.
{ const [x, y] = box(5);
  label(x, y, "46. Text in a reusable drawing (Form XObject)", "One stored drawing with the word DRAFT, placed three times at", "different sizes and angles, as watermarks and headers often are.");
  xobjects.Fx1 = add(stream("/Type /XObject /Subtype /Form /BBox [0 0 120 30] /Resources << /Font << /F2 " + ref(helvB) + " >> >>",
    `${PANEL} rg BT /F2 28 Tf 2 6 Td (DRAFT) Tj ET`));
  c += `q 1 0 0 1 ${x} ${y + 50} cm /Fx1 Do Q\n`;
  c += `q 0.6 0 0 0.6 ${x + 10} ${y + 10} cm /Fx1 Do Q\n`;
  c += `q ${f2(Math.cos(0.35) * 1.2)} ${f2(Math.sin(0.35) * 1.2)} ${f2(-Math.sin(0.35) * 1.2)} ${f2(Math.cos(0.35) * 1.2)} ${x + 105} ${y + 8} cm /Fx1 Do Q\n`; }

// Optional content (layers): shown, hidden, print only, screen only and nested.
const ocgs = {};
const ocg = (name, usage = "") => (ocgs[name] = add(`<< /Type /OCG /Name (${name}) ${usage}>>`));
{ const [x, y] = box(6);
  label(x, y, "47. Text on PDF layers", "Each line is on its own layer. A PDF viewer shows the first, third and", "fifth; printing shows the second instead of the third.");
  ocg("Shown layer"); ocg("Print-only layer", "/Usage << /Print << /PrintState /ON >> /View << /ViewState /OFF >> >> ");
  ocg("Screen-only layer", "/Usage << /Print << /PrintState /OFF >> /View << /ViewState /ON >> >> ");
  ocg("Hidden layer"); ocg("Outer layer (shown)"); ocg("Inner layer (hidden)");
  for (const k of Object.keys(ocgs)) props["OC" + ocgs[k]] = ocgs[k];
  const on = (name, s, yy, colour = BLACK) => { c += `/OC /OC${ocgs[name]} BDC ${colour} rg BT /N1 11 Tf ${x} ${yy} Td ${hex(noto, s)} Tj ET 0 g EMC\n`; };
  on("Shown layer", "1. On a layer that is shown", y + 78);
  on("Print-only layer", "2. Only when printed", y + 62, RED);
  on("Screen-only layer", "3. Only on screen, not printed", y + 46, BLUE);
  on("Hidden layer", "4. On a hidden layer", y + 30, GREEN);
  c += `/OC /OC${ocgs["Outer layer (shown)"]} BDC BT /N1 11 Tf ${x} ${y + 14} Td ${hex(noto, "5. Outer layer shown,")} Tj ET `;
  c += `/OC /OC${ocgs["Inner layer (hidden)"]} BDC ${ORANGE} rg BT /N1 11 Tf ${x + 120} ${y + 14} Td ${hex(noto, "inner one hidden")} Tj ET 0 g EMC EMC\n`; }

// Glyphs that aren't there: glyph 0 (.notdef), a code a standard font doesn't define, U+FFFD.
{ const [x, y] = box(7);
  label(x, y, "48. Missing letters", "Glyph number 0 (the font's 'missing' box), a code the standard font", "doesn't define (readers differ), and the replacement character.");
  c += `BT /N1 14 Tf ${x} ${y + 62} Td ${hex(noto, "Glyph 0: [")} Tj <0000> Tj ${hex(noto, "]")} Tj ET\n`;
  c += `BT /F1 14 Tf ${x} ${y + 38} Td (Undefined code: [\\201]) Tj ET\n`;
  c += `BT /N1 14 Tf ${x} ${y + 14} Td ${hex(noto, "Replacement: [\uFFFD]")} Tj ET\n`; }

// Render modes 4 to 6: the text paints and also becomes a clip for what follows.
{ const [x, y] = box(8);
  label(x, y, "49. Text that paints and clips (modes 4 to 6)", "Fill, outline, or both, and the letters also clip the photo drawn", "afterwards. Render modes 0 to 3 are on page 1, mode 7 on page 2.");
  [[4, "Fill + clip", y + 58], [5, "Outline + clip", y + 32], [6, "Both + clip", y + 6]].forEach(([mode, s, yy]) => {
    c += `q ${BLUE} RG ${ORANGE} rg 0.8 w BT ${mode} Tr /F2 20 Tf ${x} ${yy} Td (${s}) Tj ET 0 Tr 120 0 0 12 ${x + 40} ${yy - 2} cm /Im1 Do Q\n`;
  }); }

// Japanese written top to bottom (Identity-V: vertical writing in the font), and across.
{ const [x, y] = box(9);
  label(x, y, "50. Japanese across and top to bottom", "The same words in one font, written across and in true vertical", "writing (the PDF's vertical mode), as Japanese layouts use.");
  const jhex = (s) => "<" + [...s].map((ch) => japanese.encodeCharacter(ch).toString(16).padStart(4, "0")).join("") + ">";
  c += `BT /J1 16 Tf ${x} ${y + 50} Td ${jhex("縦書きと横書き")} Tj ET\n`;
  c += `BT /J2 10 Tf ${x + 180} ${y + 84} Td ${jhex("縦書きのテキスト")} Tj ET\n`; }
endPage();

// ===== Page 6: comments and form fields =====
header("Page 6: comments and form fields", "Comments and form fields carry their own drawing (appearance) with text in it, separate from the page.",
  "Converters may keep them, drop them, or turn their text into shapes.");
const annots6 = [];
const ap = (w, h, draw) => add(stream(`/Type /XObject /Subtype /Form /BBox [0 0 ${w} ${h}] /Resources << /Font << /Helv ${ref(helv)} /HeBo ${ref(helvB)} /ZaDb ${ref(dingbats)} >> >>`, draw));
const fields = [];

{ const [x, y] = box(0);
  label(x, y, "51. Text box comment", "A comment with its own text, drawn in a box (a FreeText annotation).", "It sits on top of the page, not in it.");
  const a = ap(200, 50, `1 1 0.85 rg ${RED} RG 1 w 0.5 0.5 199 49 re B 0 g BT /Helv 12 Tf 8 30 Td (Engrave the logo at 30% power) Tj 0 -16 Td (and cut the outline last.) Tj ET`);
  annots6.push(add(`<< /Type /Annot /Subtype /FreeText /Rect [${x} ${y + 20} ${x + 200} ${y + 70}] /Contents (Engrave the logo at 30% power and cut the outline last.) /DA (0 g /Helv 12 Tf) /F 4 /AP << /N ${ref(a)} >> >>`)); }

{ const [x, y] = box(1);
  label(x, y, "52. Callout comment", "A text box with a leader line pointing at something on the page", "(a FreeText callout).");
  c += `${PANEL} rg ${x + 8} ${y + 8} 30 30 re f 0 g\n`;
  const a = ap(200, 80, `${BLUE} RG 1 w 22 8 m 90 52 l S 22 8 m 30 13 l 26 16 l h B 1 1 1 rg 90 40 108 30 re B 0 g BT /Helv 11 Tf 96 51 Td (Drill a 3 mm hole) Tj ET`);
  annots6.push(add(`<< /Type /Annot /Subtype /FreeText /IT /FreeTextCallout /Rect [${x + 8} ${y + 8} ${x + 208} ${y + 88}] /CL [${x + 30} ${y + 16} ${x + 98} ${y + 60} ${x + 98} ${y + 60}] /LE /OpenArrow /Contents (Drill a 3 mm hole) /DA (0 g /Helv 11 Tf) /F 4 /AP << /N ${ref(a)} >> >>`)); }

{ const [x, y] = box(2);
  label(x, y, "53. Stamp", "A rubber-stamp comment with its own lettering, as review stamps", "(Approved, Draft) are added.");
  const a = ap(150, 50, `${RED} RG 3 w 4 4 142 42 re S ${RED} rg BT /HeBo 22 Tf 13 17 Td (APPROVED) Tj ET`);
  annots6.push(add(`<< /Type /Annot /Subtype /Stamp /Name /Approved /Rect [${x + 20} ${y + 20} ${x + 170} ${y + 70}] /Contents (Approved) /F 4 /AP << /N ${ref(a)} >> >>`)); }

{ const [x, y] = box(3);
  label(x, y, "54. Sticky note", "A note icon on the page; its text only shows in a pop-up when you", "open it. The page shows just the icon.");
  const a = ap(20, 20, `1 0.85 0.2 rg 0 G 0.6 w 1 1 18 18 re B 0 g 4 13 m 16 13 l 4 9 m 16 9 l 4 5 m 12 5 l S`);
  annots6.push(add(`<< /Type /Annot /Subtype /Text /Name /Comment /Rect [${x + 10} ${y + 40} ${x + 30} ${y + 60}] /Contents (This text is only in the note's pop-up.) /T (Reviewer) /C [1 0.85 0.2] /F 28 /AP << /N ${ref(a)} >> >>`));
  t("F1", 12, x + 40, y + 46, "<- the note"); }

// Form fields. Each is a field and its widget in one dictionary; appearances are drawn by hand.
const field = (dict, rect, draw) => {
  const [x0, y0, x1, y1] = rect;
  const a = draw == null ? "" : `/AP << /N ${ref(ap(f2(x1 - x0), f2(y1 - y0), draw))} >>`;
  const id = add(`<< /Type /Annot /Subtype /Widget /F 4 /Rect [${rect.join(" ")}] /MK << /BC [0 0 0] /BG [1 1 1] >> ${dict} ${a} >>`);
  fields.push(id); annots6.push(id); return id;
};
const frame = (w, h) => `1 1 1 rg 0 G 0.8 w 0.4 0.4 ${f2(w - 0.8)} ${f2(h - 0.8)} re B 0 g `;

{ const [x, y] = box(4);
  label(x, y, "55. Filled text field", "A form field someone has typed into. Its text is drawn by the field,", "not the page.");
  field(`/FT /Tx /T (name) /V (Jane Maker) /DA (/Helv 12 Tf 0 g)`, [x, y + 46, x + 200, y + 70], frame(200, 24) + "/Tx BMC BT /Helv 12 Tf 4 7 Td (Jane Maker) Tj ET EMC");
  small(x, y + 36, "Name"); }

{ const [x, y] = box(5);
  label(x, y, "56. Comb and password fields", "A comb field (one letter per box, a set number of letters) and a", "password field, which shows dots instead of its text.");
  const cells = Array.from({ length: 5 }, (_, i) => `${f2(i * 24)} 0 m ${f2(i * 24)} 24 l S`).join(" ");
  field(`/FT /Tx /T (code) /V (AB123) /MaxLen 6 /Ff 16777216 /DA (/Helv 14 Tf 0 g)`, [x, y + 52, x + 144, y + 76],
    frame(144, 24) + cells + " /Tx BMC BT /Helv 14 Tf " + [..."AB123"].map((ch, i) => `1 0 0 1 ${f2(i * 24 + 7)} 7 Tm (${ch}) Tj`).join(" ") + " ET EMC");
  field(`/FT /Tx /T (password) /V (secret) /Ff 8192 /DA (/Helv 12 Tf 0 g)`, [x, y + 14, x + 144, y + 38],
    frame(144, 24) + "/Tx BMC BT /ZaDb 9 Tf 6 8 Td (llllll) Tj ET EMC");
  small(x + 150, y + 60, "Comb (6 letters)"); small(x + 150, y + 22, "Password"); }

{ const [x, y] = box(6);
  label(x, y, "57. Multi-line field, and one with no drawing", "Left: a field with wrapped lines. Right: a filled field with no", "drawing of its own, so the viewer or converter has to draw it.");
  field(`/FT /Tx /T (notes) /V (Cut on 3 mm plywood,\rtwo copies, sanded edges.) /Ff 4096 /DA (/Helv 10 Tf 0 g)`, [x, y + 20, x + 120, y + 76],
    frame(120, 56) + "/Tx BMC BT /Helv 10 Tf 4 42 Td (Cut on 3 mm plywood,) Tj 0 -12 Td (two copies, sanded) Tj 0 -12 Td (edges.) Tj ET EMC");
  field(`/FT /Tx /T (undrawn) /V (Drawn by the viewer) /DA (/Helv 10 Tf 0 0 1 rg)`, [x + 128, y + 52, x + 238, y + 76], null); }

{ const [x, y] = box(7);
  label(x, y, "58. Drop-down list and tick box", "A drop-down showing its chosen item, and a ticked box whose tick is a", "letter of the Dingbats font.");
  field(`/FT /Ch /T (material) /Ff 131072 /Opt [(3 mm plywood) (6 mm acrylic) (Cardboard)] /V (6 mm acrylic) /DA (/Helv 12 Tf 0 g)`, [x, y + 50, x + 150, y + 74],
    frame(150, 24) + "/Tx BMC BT /Helv 12 Tf 4 7 Td (6 mm acrylic) Tj ET EMC 0.85 g 132 1 17 22 re f 0 g 136 15 m 145 15 l 140.5 8 l f");
  const tickOn = ap(18, 18, frame(18, 18) + "BT /ZaDb 14 Tf 3 4 Td (4) Tj ET"), tickOff = ap(18, 18, frame(18, 18));
  const tick = add(`<< /Type /Annot /Subtype /Widget /F 4 /Rect [${x} ${y + 16} ${x + 18} ${y + 34}] /FT /Btn /T (sanded) /V /Yes /AS /Yes /MK << /CA (4) >> /AP << /N << /Yes ${ref(tickOn)} /Off ${ref(tickOff)} >> >> >>`);
  fields.push(tick); annots6.push(tick);
  t("F1", 12, x + 26, y + 20, "Sand the edges"); }

{ const [x, y] = box(8);
  label(x, y, "59. Signature field", "An unsigned signature field with its own drawing (name, date, scribble).", "Some readers (MuPDF) draw their own Sign mark instead. Not signed.");
  field(`/FT /Sig /T (signature)`, [x, y + 10, x + 220, y + 80],
    `0.97 0.97 1 rg 0.4 0.4 0.8 RG 0.8 w 0.4 0.4 219.2 69.2 re B ${BLUE} RG 1.4 w 10 30 m 25 60 35 10 50 40 c 60 58 70 20 85 35 c 95 45 100 30 112 38 c S 0 g BT /HeBo 10 Tf 120 50 Td (Jane Maker) Tj /Helv 8 Tf 0 -14 Td (Signed: 2026-12-06) Tj 0 -12 Td (Reason: approved) Tj ET`); }

{ const [x, y] = box(9);
  label(x, y, "What to compare", "Comments and fields sit above the page and have their own text.");
  small(x, y + 85, "A converter that draws the page as a viewer shows it keeps their text,");
  small(x, y + 75, "usually as shapes or as plain text. One that reads only the page itself");
  small(x, y + 65, "leaves them out. Box 57's right field has no drawing: what shows there");
  small(x, y + 55, "depends on whether the converter draws it from the field's value.");
  small(x, y + 40, "The field values are also in the form data (Jane Maker, AB123, and so on)."); }
endPage(annots6);

// Resources (filled in as the boxes needed them), pages, catalog (form and layers).
const dictOf = (o) => Object.entries(o).map(([k, v]) => `/${k} ${ref(v)}`).join(" ");
const shadowImage = await softShadow("Soft shadow", 18, shadowBox);
xobjects.Im9 = shadowImage;
const resources = add(`<< /Font << ${dictOf(fonts)} >> /XObject << ${dictOf(xobjects)} >> /Shading << ${dictOf(shadings)} >> /Pattern << ${dictOf(patterns)} >> /ExtGState << ${dictOf(states)} >> /Properties << ${dictOf(props)} >> >>`);
const pagesId = objs.length + pages.length + 1;
const kids = pages.map(({ contents, annots }) =>
  add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 842] /Contents ${ref(contents)} /Resources ${ref(resources)} ${annots.length ? `/Annots [${annots.map(ref).join(" ")}]` : ""} >>`));
add(`<< /Type /Pages /Kids [${kids.map(ref).join(" ")}] /Count ${kids.length} >>`);
if (objs.length !== pagesId) throw new Error("pages id mismatch");
const all = Object.values(ocgs);
const O = (name) => ref(ocgs[name]);
const cat = add(`<< /Type /Catalog /Pages ${ref(pagesId)}
  /OCProperties << /OCGs [${all.map(ref).join(" ")}] /D << /Order [${all.map(ref).join(" ")}] /OFF [${O("Print-only layer")} ${O("Hidden layer")} ${O("Inner layer (hidden)")}]
    /AS [<< /Event /View /Category [/View] /OCGs [${O("Print-only layer")} ${O("Screen-only layer")}] >> << /Event /Print /Category [/Print] /OCGs [${O("Print-only layer")} ${O("Screen-only layer")}] >>] >> >>
  /AcroForm << /Fields [${fields.map(ref).join(" ")}] /DA (/Helv 0 Tf 0 g) /DR << /Font << /Helv ${ref(helv)} /ZaDb ${ref(dingbats)} >> >> >> >>`);

let out = "%PDF-1.7\n%\xE2\xE3\xCF\xD3\n";
const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
const xref = out.length;
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
out += `trailer\n<< /Size ${objs.length + 1} /Root ${ref(cat)} >>\nstartxref\n${xref}\n%%EOF\n`;

// The soft shadow: the words drawn by MuPDF, blurred, as the transparency (soft mask) of a dark
// grey picture. Returns the picture's object number.
async function softShadow(text, size, { w, h }) {
  const S = 4, doc = new mupdf.PDFDocument();
  const res = doc.addObject(doc.newDictionary());
  const fd = doc.newDictionary(); fd.put("F", doc.addSimpleFont(new mupdf.Font("Helvetica-Bold"), "Latin")); res.put("Font", fd);
  doc.insertPage(0, doc.addPage([0, 0, w, h], 0, res, `BT /F ${size} Tf 6 ${f2(h / 2 - size * 0.36)} Td (${text}) Tj ET`));
  const pix = doc.loadPage(0).toPixmap(mupdf.Matrix.scale(S, S), mupdf.ColorSpace.DeviceGray, false);
  const W = pix.getWidth(), H = pix.getHeight(), src = pix.getPixels();
  let a = Float32Array.from(src, (v) => 255 - v);
  const blur = (r) => { // box blur, horizontal then vertical
    const b = new Float32Array(a.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, k = 0; for (let d = -r; d <= r; d++) { const xx = x + d; if (xx >= 0 && xx < W) { s += a[y * W + xx]; k++; } } b[y * W + x] = s / k; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, k = 0; for (let d = -r; d <= r; d++) { const yy = y + d; if (yy >= 0 && yy < H) { s += b[yy * W + x]; k++; } } a[y * W + x] = s / k; }
  };
  blur(6); blur(6); blur(6);
  const alpha = String.fromCharCode(...Array.from(a, (v) => Math.min(255, Math.round(v * 0.8))));
  const mask = add(stream(`/Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8`, alpha));
  return add(stream(`/Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8 /SMask ${ref(mask)}`, "\x50".repeat(W * H)));
}

/* ---------- Pages 3 and 4: typography and languages, laid out and shaped by Edge ---------- */

const ff = (name, file) => `@font-face { font-family: "${name}"; src: url("${pathToFileURL(path.join(CACHE, file)).href}"); }`;
const htmlBox = (i, title, l1, l2, body) => {
  const [x, y] = box(i);
  return `<div class="t" style="left:${x}pt; top:${842 - y - 118 - 9}pt">${title}</div>
<div class="d" style="left:${x}pt; top:${842 - y - 107 - 6.5}pt">${l1}</div>${l2 ? `<div class="d" style="left:${x}pt; top:${842 - y - 97 - 6.5}pt">${l2}</div>` : ""}
<div class="b" style="left:${x}pt; top:${842 - y - 85}pt">${body}</div>`;
};
const htmlPage = (title, l1, l2, boxes) => `<section class="page">
<div class="h">${title}</div><div class="d" style="left:40pt; top:${842 - 788 - 6.5}pt">${l1}</div><div class="d" style="left:40pt; top:${842 - 778 - 6.5}pt">${l2}</div>
${boxes.map((b, i) => htmlBox(i, ...b)).join("\n")}</section>`;
const G = (s, feat = "", extra = "") => `<div style="font-family:Garamond; font-size:19pt; ${feat ? `font-feature-settings:${feat};` : ""} ${extra}">${s}</div>`;

const page3 = htmlPage("Page 3: typography", "Fonts can swap letters for joined or alternative shapes, and the layout can move them. Made by a web",
  "browser's PDF printer. Compare Keep text editable off and on: editable text may lose these shapes.", [
  ["21. Ligatures", "Letters joined into one shape: standard (fi, ffl), off, and the", "rarer kinds (ct, st). The text still reads as separate letters.",
    G("office, waffle, fjord") + G("office, waffle, fjord", "", "font-variant-ligatures:none; color:#888") + G("Actress, first, strict", "'dlig', 'hlig'")],
  ["22. Small capitals", "True small capitals from the font, all small capitals, and ones the", "browser fakes by shrinking capitals (the font has none).",
    G("Small Capitals", "", "font-variant-caps:small-caps") + G("NASA and UNESCO", "", "font-variant-caps:all-small-caps") +
    `<div style="font-family:Arial; font-size:17pt; font-variant-caps:small-caps">Fake small caps</div>`],
  ["23. Numbers and fractions", "Old-style figures (they rise and fall like letters), lining figures,", "fractions and raised endings made by the font.",
    G("Old style 1234567890", "'onum'") + G("Lining 1234567890", "'lnum'") + G("1/2  3/4  5/8  1st 2nd", "'frac', 'ordn'")],
  ["24. Swashes, alternates and script", "Decorated capitals and the long s from the font's alternatives, and a", "handwriting font whose letters join up.",
    G("Quaint Quills Tea", "'swsh'") + G("Historic sense", "'hist'") + `<div style="font-family:Vibes; font-size:24pt; line-height:1.1">Handwritten script</div>`],
  ["25. Kerning on and off, and tight spacing", "The font's kerning (AV, To, Wa closer), the same with it off, and", "letter spacing so tight the letters overlap.",
    `<div style="font-family:Noto; font-size:20pt">AVATAR To Wave</div><div style="font-family:Noto; font-size:20pt; font-kerning:none; color:#888">AVATAR To Wave</div><div style="font-family:Noto; font-size:20pt; letter-spacing:-3pt; font-weight:700">TIGHTLY SET</div>`],
  ["26. Text on a path (from a web page)", "Text set along a circle and a wave by the browser, which writes", "each letter at its own place and angle.",
    `<svg width="240pt" height="85pt" viewBox="0 0 240 85"><defs><path id="arc" d="M10,80 A60,60 0 0 1 130,80"/><path id="wave" d="M140,50 q15,-25 30,0 t30,0 t30,0"/></defs>
    <text style="font-family:Noto; font-size:12px"><textPath href="#arc">TEXT ON A CIRCLE</textPath></text><text style="font-family:Noto; font-size:11px; fill:#00f"><textPath href="#wave">Along a wave line</textPath></text></svg>`],
  ["27. Underline and other lines", "Underline, strikethrough, overline, a wavy underline and a double", "one, drawn by the browser as lines next to the text.",
    `<div style="font-family:Noto; font-size:13pt; line-height:1.45"><u>Underlined</u> &nbsp; <s>Struck through</s> &nbsp; <span style="text-decoration:overline">Overlined</span><br>
    <span style="text-decoration:underline wavy red">Wavy underline</span> &nbsp; <span style="text-decoration:underline double blue">Double underline</span></div>`],
  ["28. Shadow and gradient text", "A blurred shadow, a sharp coloured shadow, and letters filled with a", "colour fade, as web pages draw them.",
    `<div style="font-family:Noto; font-weight:700; font-size:20pt; text-shadow:2pt 2pt 3pt rgba(0,0,0,.6)">Blurred shadow</div>
    <div style="font-family:Noto; font-weight:700; font-size:20pt; text-shadow:2pt 2pt 0 #f80">Sharp shadow</div>
    <div style="font-family:Noto; font-weight:900; font-size:22pt; background:linear-gradient(90deg,#1a4de6,#ff8000); -webkit-background-clip:text; background-clip:text; color:transparent; width:max-content">Gradient letters</div>`],
  ["29. Slanted and turned in 3D", "Slanted by a skew, turned, and turned away in 3D with perspective, as", "web pages transform text.",
    `<div style="font-family:Noto; font-size:18pt; transform:skewX(-20deg); width:max-content; margin-left:6pt">Skewed text</div>
    <div style="font-family:Noto; font-size:16pt; transform:rotate(-8deg); width:max-content; margin:4pt 0 0 6pt">Turned text</div>
    <div style="perspective:120pt; margin-top:4pt"><div style="font-family:Noto; font-size:20pt; font-weight:700; transform:rotateY(45deg); transform-origin:left; width:max-content">In perspective</div></div>`],
  ["30. Vertical writing", "Japanese set top to bottom, with a Latin word upright and two digits", "set across inside it, and Latin text turned sideways.",
    `<div style="display:flex; gap:16pt; height:85pt"><div style="writing-mode:vertical-rl; font-family:JP; font-size:11pt; line-height:1.4">縦の<span style="text-orientation:upright">CNC</span>は<span style="text-combine-upright:all">12</span>月</div>
    <div style="writing-mode:vertical-rl; font-family:JP; font-size:11pt">日本語の文章</div><div style="writing-mode:vertical-rl; font-family:Noto; font-size:11pt">Sideways text</div></div>`],
]);

const S = (family, s, extra = "") => `<div style="font-family:${family}; font-size:20pt; line-height:1.35; ${extra}">${s}</div>`;
const page4 = htmlPage("Page 4: languages and Unicode", "Scripts whose letters change shape and join, run right to left, or stack marks, and characters beyond",
  "plain Latin. Made by a web browser's PDF printer. Compare Keep text editable off and on.", [
  ["31. Arabic", "Letters join and change shape with their neighbours, right to left.", "Editable text must be shaped again by the receiving software.",
    S("Arabic, Noto", "مرحبا بالعالم", "direction:rtl; text-align:right") + S("Arabic, Noto", "الليزر ١٢٣ والخشب", "direction:rtl; text-align:right; font-size:17pt")],
  ["32. Hebrew", "Right to left, with and without vowel marks under and over the", "letters.",
    S("Hebrew", "שלום עולם", "direction:rtl; text-align:right") + S("Hebrew", "שָׁלוֹם עוֹלָם", "direction:rtl; text-align:right")],
  ["33. Mixed directions in one line", "English with Arabic and Hebrew words, and an Arabic line with", "English and numbers: each run keeps its own direction.",
    S("Noto", "Order <bdi style='font-family:Arabic'>طلب</bdi> 66 for <bdi style='font-family:Hebrew'>שלום</bdi> wood", "font-size:15pt") +
    S("Arabic, Noto", "قطع 25 mm من Plywood اليوم", "direction:rtl; text-align:right; font-size:16pt")],
  ["34. Devanagari (Hindi)", "Letters combine into new shapes (conjuncts) and vowel signs move", "before the letter they follow.",
    S("Deva", "नमस्ते दुनिया") + S("Deva", "क्षत्रिय ज्ञान श्री", "font-size:17pt")],
  ["35. Thai", "No spaces between words, and tone marks stacked above the vowels.", "",
    S("Thai", "สวัสดีชาวโลก") + S("Thai", "เครื่องตัดเลเซอร์", "font-size:17pt")],
  ["36. Chinese (simplified)", "Thousands of different characters, each in a square; the font is", "embedded as a small subset.",
    S("SC", "你好，世界") + S("SC", "激光切割机", "font-size:17pt")],
  ["37. Japanese", "Kana and kanji mixed in one line, with full-width punctuation.", "",
    S("JP", "こんにちは、世界。") + S("JP", "レーザー彫刻機", "font-size:17pt")],
  ["38. Korean", "Hangul: letters grouped into square syllable blocks.", "",
    S("KR", "안녕하세요 세계") + S("KR", "레이저 커팅", "font-size:17pt")],
  ["39. Accents, combining marks and symbols", "é as one character and as e plus an accent mark, stacked marks,", "Vietnamese, Greek, Cyrillic and maths symbols.",
    S("Noto", "café / cafe\u0301 · a\u0308\u0301 o\u0323\u0302", "font-size:15pt") + S("Noto", "Tiếng Việt · Ωμέγα · Привет", "font-size:15pt") + S("Noto", "∑ ∞ ≠ ± ° µ ½ € → ✓", "font-size:15pt")],
  ["40. Emoji and icon fonts", "Colour emoji (a skin tone, a flag, a family made of joined emoji) and", "icons that use private character codes (Font Awesome).",
    S("Emoji", "🔥 👍🏽 🇳🇿 👨‍👩‍👧 ✂️", "font-size:22pt") + S("FA", "\uf0c4 \uf06d \uf545 \uf3a5 \uf0e7", "font-size:22pt; color:#c2410c")],
]);

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${ff("Garamond", "EBGaramond.ttf")} ${ff("Vibes", "GreatVibes.ttf")} ${ff("Noto", "NotoSans.ttf")} ${ff("Arabic", "NotoNaskhArabic.ttf")}
${ff("Hebrew", "NotoSansHebrew.ttf")} ${ff("Deva", "NotoSansDevanagari.ttf")} ${ff("Thai", "NotoSansThai.ttf")} ${ff("JP", "NotoSansJP.ttf")}
${ff("KR", "NotoSansKR.ttf")} ${ff("SC", "NotoSansSC.ttf")} ${ff("Emoji", "NotoColorEmoji.ttf")} ${ff("FA", "fa-solid-900.ttf")}
@page { size: 595pt 842pt; margin: 0; }
body { margin: 0; }
.page { position: relative; width: 595pt; height: 842pt; overflow: hidden; page-break-after: always; font-family: Arial, sans-serif; }
.page > div { position: absolute; white-space: nowrap; }
.h { left: 40pt; top: ${842 - 800 - 11}pt; font: bold 14pt Arial; }
.t { font: bold 11pt Arial; }
.d { font: 8pt Arial; color: #808080; }
.b { width: 240pt; height: 85pt; overflow: visible; }
</style></head><body>${page3}${page4}</body></html>`;
const htmlFile = path.join(CACHE, "text-pages.html");
fs.writeFileSync(htmlFile, html);
const browser = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true, args: ["--allow-file-access-from-files"] });
let browserPdf;
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(htmlFile).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const failed = await page.evaluate(() => [...document.fonts].filter((f) => f.status !== "loaded").map((f) => f.family));
  if (failed.length) throw new Error("fonts not loaded: " + failed.join(", "));
  browserPdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
} finally { await browser.close(); }

/* ---------- Put it together ---------- */

const pdf = mupdf.Document.openDocument(Buffer.from(out, "latin1"), "application/pdf");
// Embedded fonts. /N2 and /N3 are copies of /N1 with a wrong text map and with none. /J2 is /J1
// written top to bottom (Identity-V).
const fontDict = pdf.findPage(0).get("Resources").get("Font");
const copyOf = (obj) => { const d = pdf.newDictionary(); obj.forEach((v, k) => d.put(k, v)); return pdf.addObject(d); };
const n1 = pdf.addFont(noto);
fontDict.put("N1", n1);
const wrong = copyOf(n1.resolve());
const cmapLines = [..."LASER"].map((ch, i) => `<${noto.encodeCharacter(ch).toString(16).padStart(4, "0")}> <${"WRONG".charCodeAt(i).toString(16).padStart(4, "0")}>`);
wrong.put("ToUnicode", pdf.addStream(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Wrong def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${cmapLines.length} beginbfchar
${cmapLines.join("\n")}
endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`, {}));
fontDict.put("N2", wrong);
const none = copyOf(n1.resolve());
none.delete("ToUnicode");
fontDict.put("N3", none);
fontDict.put("G1", pdf.addFont(garamond));
const j1 = pdf.addFont(japanese);
fontDict.put("J1", j1);
const j2 = copyOf(j1.resolve());
j2.put("Encoding", pdf.newName("Identity-V"));
fontDict.put("J2", j2);

// Page 1 from features.pdf, pages 3 and 4 from the browser.
const features = mupdf.Document.openDocument(fs.readFileSync(path.join(HERE, "features.pdf")), "application/pdf");
const browserDoc = mupdf.Document.openDocument(browserPdf, "application/pdf");
pdf.graftPage(0, features, 0);
pdf.graftPage(2, browserDoc, 0);
pdf.graftPage(3, browserDoc, 1);
pdf.subsetFonts();
const bytes = pdf.saveToBuffer("garbage=compact,compress").asUint8Array();
fs.writeFileSync(path.join(HERE, "text.pdf"), bytes);
console.log(`text.pdf: ${pdf.countPages()} pages, ${Math.round(bytes.length / 1024)} KB`);
