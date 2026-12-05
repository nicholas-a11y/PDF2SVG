// Writes test/features.pdf, and the same file as public/demo/features.pdf (the site's Demo PDF): a
// 5-page PDF to convert with different options and compare side by side, like things together.
// Page 1: text and fonts. Page 2: lines. Page 3: fills, text on fills, and photos. Page 4: cropping,
// true size and PDF features (hidden layer, comments, off-page artwork). Page 5: one design painted in eight
// stacking orders. Each box says what it contains and what each option changes.
// Every colour is an exact LightBurn palette colour, so the PDF uses few layers: C00 black, C01 blue,
// C02 red, C03 green, C04 yellow (page 5's panel), C05 orange, C08 light grey (panels) and C16 grey
// (descriptions), plus images.
// Page 1 embeds three SIL Open Font License fonts, downloaded from the google/fonts repo at run time,
// and needs the mupdf devDependency (npm install).
import fs from "fs";
import * as mupdf from "mupdf";

const objs = [];
const add = (s) => (objs.push(s), objs.length);
const ref = (id) => `${id} 0 R`;
const stream = (dict, data) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);

// --- shared resources ---
const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const fontB = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
const fontM = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>"); // every glyph 0.6 em wide
const std = (n) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`);
const MORE = { F4: "Times-Roman", F5: "Helvetica-Oblique", F6: "Helvetica-BoldOblique", F7: "Times-Bold", F8: "Times-Italic",
  F9: "Times-BoldItalic", F10: "Courier-Bold", F11: "Courier-Oblique", F12: "Courier-BoldOblique" };
const moreFonts = Object.entries(MORE).map(([k, n]) => `/${k} ${ref(std(n))}`).join(" ");

// 384x256 RGB photo-like bitmap (smooth colour field with a dark disc), uncompressed here, compressed
// on save. Laser software crops a photo on its own pixel grid, so a coarse photo gives stepped edges.
const IW = 384, IH = 256;
let px = "";
for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) {
  const d = Math.hypot(x - 240, y - 120) < 64;
  px += String.fromCharCode(d ? 30 : (x * 255 / (IW - 1)) | 0, d ? 30 : (y * 255 / (IH - 1)) | 0, d ? 60 : 160);
}
const image = add(stream(`/Type /XObject /Subtype /Image /Width ${IW} /Height ${IH} /ColorSpace /DeviceRGB /BitsPerComponent 8`, px));

// 480x310 wood grain (light tan with darker grain lines), for the business card: about 145 dpi at
// 85 x 55 mm.
const WW = 480, WH = 310;
let wood = "";
for (let y = 0; y < WH; y++) for (let x = 0; x < WW; x++) {
  const t = y / WH * 7 + 0.6 * Math.sin(x / WW * 3.1 + 0.5) + 0.2 * Math.sin(x / WW * 11 + y / WH * 2);
  const g = Math.pow(0.5 + 0.5 * Math.sin(t * 2 * Math.PI), 8) * 0.3 + 0.04 * Math.sin(x * 0.9 + y * 2.3);
  wood += String.fromCharCode(...[226, 190, 140].map((v) => Math.max(0, Math.min(255, Math.round(v * (1 - g))))));
}
const woodImage = add(stream(`/Type /XObject /Subtype /Image /Width ${WW} /Height ${WH} /ColorSpace /DeviceRGB /BitsPerComponent 8`, wood));

// A horizontal blue-to-yellow fade, painted under a clip (its coordinates are set by the cm before sh).
const shading = add(`<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 240 0] /Extend [true true]
  /Function << /FunctionType 2 /Domain [0 1] /C0 [0.1 0.3 0.9] /C1 [1 0.85 0.1] /N 1 >> >>`);
const gsHalf = add("<< /Type /ExtGState /ca 0.5 /CA 0.5 >>");
const ocg = add("<< /Type /OCG /Name (Hidden layer) >>");

// --- layout: 2 columns x 5 rows of 240x85 boxes, a title and up to two lines of description above each ---
const COL = [40, 320], ROW = [620, 480, 340, 200, 60];
const box = (i) => [COL[i % 2], ROW[Math.floor(i / 2)]];
const BLACK = "0 0 0", BLUE = "0 0 1", RED = "1 0 0", GREEN = "0 0.878 0", ORANGE = "1 0.502 0";
const PANEL = "0.706 0.706 0.706", GREY = "0.502 0.502 0.502"; // C08 panels, C16 descriptions
const PANEL5 = "0.816 0.816 0"; // C04, page 5's panel only: its layer is ordered by page 5 alone
let c = "";
const header = (x, title, ...lines) => {
  c += `0 g BT /F2 14 Tf ${x} 800 Td (${esc(title)}) Tj ET\n`;
  lines.forEach((l, i) => { c += `${GREY} rg BT /F1 8 Tf ${x} ${788 - i * 10} Td (${esc(l)}) Tj ET 0 g\n`; });
};
const label = (x, y, title, l1, l2 = "") => {
  c += `0 g BT /F2 11 Tf ${x} ${y + 118} Td (${esc(title)}) Tj ET\n`;
  c += `${GREY} rg BT /F1 8 Tf ${x} ${y + 107} Td (${esc(l1)}) Tj ET\n`;
  if (l2) c += `BT /F1 8 Tf ${x} ${y + 97} Td (${esc(l2)}) Tj ET\n`;
  c += `0 g\n`;
};
const small = (x, y, s) => { c += `${GREY} rg BT /F1 7 Tf ${x} ${y} Td (${esc(s)}) Tj ET 0 g\n`; };
const t = (fnt, size, x, y, s, extra = "") => { c += `BT /${fnt} ${size} Tf ${extra} ${x} ${y} Td (${esc(s)}) Tj ET\n`; };
const circle = (cx, cy, r) => {
  const k = 0.5523 * r;
  return `${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c ` +
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c ` +
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c h `;
};
const photo = (w, h, x, y) => { c += `q ${w} 0 0 ${h} ${x} ${y} cm /Im1 Do Q\n`; };
const pages = [];
const endPage = (extra = "") => { pages.push({ contents: add(stream("", c)), extra }); c = ""; };

// ===== Page 1: text. /F3 is Courier (every glyph 0.6 em); /F4-/F12 the other standard fonts; /E1-/E3
// embedded fonts, added after the file is written (see the end). =====
header(40, "Page 1: text", "Compare Keep text editable off and on; with it on, also Reflow text and Outline missing fonts.",
  "Text kept editable is set by the receiving software, in the fonts installed on that computer.");

{ const [x, y] = box(0);
  label(x, y, "1. Text: outlined or editable", "Editable OFF: the letters become shapes that look like the PDF.", "Editable ON: text you can retype, set in a font from your computer.");
  t("F2", 30, x, y + 50, "Hello 123");
  t("F1", 14, x, y + 22, "Change one word in this line."); }

{ const [x, y] = box(1);
  label(x, y, "2. Standard PDF fonts (not embedded)", "The PDF names Helvetica, Times and Courier without including them.", "Editable ON: they are set in Arial, Times New Roman and Courier New.");
  t("F1", 14, x, y + 62, "Helvetica: quick brown fox");
  t("F4", 14, x, y + 38, "Times: quick brown fox");
  t("F3", 14, x, y + 14, "Courier: quick brown fox"); }

{ const [x, y] = box(2);
  label(x, y, "3. Fonts few computers have", "Embedded in the PDF. Editable ON: another font is used unless installed;", "Outline missing fonts ON: just these become shapes.");
  t("E1", 20, x, y + 60, "Monoton 123");
  t("E2", 22, x, y + 33, "Pirata One 123");
  t("E3", 22, x, y + 6, "UnifrakturMaguntia"); }

{ const [x, y] = box(3);
  label(x, y, "4. Bold and italic", "Regular, bold, italic and bold italic. Editable ON: some SVG imports", "show italic upright (LightBurn 2.2 does); bold comes through.");
  [["F1", "F2", "F5", "F6", 62], ["F4", "F7", "F8", "F9", 38], ["F3", "F10", "F11", "F12", 14]].forEach(([r, bo, it, bi, dy]) => {
    c += `BT /${r} 13 Tf ${x} ${y + dy} Td (Regular ) Tj /${bo} 13 Tf (Bold ) Tj /${it} 13 Tf (Italic ) Tj /${bi} 13 Tf (Bold italic) Tj ET\n`;
  }); }

// Text effects drawn by the PDF itself: outline only, fill and outline, raised and lowered,
// stretched and squeezed, and turned.
{ const [x, y] = box(4);
  label(x, y, "5. Text effects", "Outline only, fill and outline, raised and lowered, stretched,", "squeezed and turned. Compare each with text editable on and off.");
  t("F2", 15, x, y + 64, "Outline only", `${BLUE} RG 0.6 w 1 Tr`);
  t("F2", 15, x, y + 40, "Fill + outline", `${ORANGE} rg ${RED} RG 1 w 2 Tr`);
  c += "0 g 0 G 1 w\n";
  c += `BT 0 Tr /F1 14 Tf ${x} ${y + 14} Td (E = mc) Tj 6 Ts /F1 9 Tf (2) Tj 0 Ts /F1 14 Tf (   H) Tj -3 Ts /F1 9 Tf (2) Tj 0 Ts /F1 14 Tf (O) Tj ET\n`;
  t("F1", 13, x + 125, y + 64, "Stretched", "0 Tr 150 Tz");
  t("F1", 13, x + 125, y + 40, "Squeezed text", "0 Tr 60 Tz");
  c += `BT 0 Tr 100 Tz /F1 13 Tf 0.940 0.342 -0.342 0.940 ${x + 150} ${y + 2} Tm (Turned 20) Tj ET\n`; }

// Invisible text (render mode 3), as on a scanned page made searchable.
{ const [x, y] = box(5);
  label(x, y, "6. Invisible text", "A picture with invisible text over it, as on a scanned page made", "searchable. In the PDF only the picture and this caption show.");
  photo(160, 80, x, y);
  t("F1", 14, x + 8, y + 34, "Searchable hidden words", "3 Tr");
  c += "BT 0 Tr ET\n"; }

// Letter-spaced heading (character spacing Tc).
{ const [x, y] = box(6);
  label(x, y, "7. Letter-spaced heading", "Reflow OFF: the wide spacing is kept. Reflow ON: the letters close up", "to the font's normal spacing.");
  c += `BT /F2 18 Tf 6 Tc ${x + 5} ${y + 50} Td (SPACED OUT) Tj 0 Tc ET\n`;
  c += `BT /F1 11 Tf 3 Tc ${x + 5} ${y + 20} Td (letter-spaced small text) Tj 0 Tc ET\n`; }

// Justified paragraph (word spacing Tw). Courier: every glyph is 0.6 em, so the stretch is exact.
{ const [x, y] = box(7), size = 9, width = 235;
  label(x, y, "8. Justified paragraph", "Reflow OFF: the right edge stays straight. Reflow ON: the stretched", "spaces go back to normal and the right edge goes ragged.");
  const lines = ["Justified text has a straight right", "edge, because the spaces between the", "words are stretched on each line to", "fill it. Reflow keeps only the start", "of each line."];
  lines.forEach((s, i) => {
    const spaces = s.split(" ").length - 1, last = i === lines.length - 1;
    const tw = last ? 0 : (width - s.length * 0.6 * size) / spaces;
    c += `BT /F3 ${size} Tf ${tw.toFixed(3)} Tw ${x} ${y + 78 - i * 15} Td (${esc(s)}) Tj 0 Tw ET\n`;
  }); }

// Columns: each row is one text object, moved to each column with Td. A gap over 2 em starts a
// new piece, so the columns stay put.
{ const [x, y] = box(8);
  label(x, y, "9. Text in columns", "Each row is one line of text with wide gaps. Reflow ON or OFF: the", "columns stay lined up (a gap wider than 2 letters starts a new piece).");
  [["Item", "Qty", "Price", "F2"], ["Coaster", "12", "4.50", "F1"], ["Keyring", "40", "2.00", "F1"], ["Sign", "1", "35.00", "F1"]].forEach(([a, b, p, fnt], i) => {
    c += `BT /${fnt} 11 Tf ${x + 5} ${y + 72 - i * 20} Td (${a}) Tj 110 0 Td (${b}) Tj 60 0 Td (${p}) Tj ET\n`;
  }); }

// Text in several colours: "Text layer" puts it all on one layer.
{ const [x, y] = box(9);
  label(x, y, "10. Text in several colours", "By colour: each colour on its own layer. Text layer set: all text", "on that one layer.");
  [[RED, "Red text", 62], [GREEN, "Green text", 38], [BLUE, "Blue text", 14]].forEach(([rgb, s, dy]) => {
    c += `${rgb} rg BT /F2 20 Tf ${x + 10} ${y + dy} Td (${s}) Tj ET\n`;
  });
  c += `0 g BT /F1 14 Tf ${x + 140} ${y + 38} Td (Black text) Tj ET\n`; }
endPage();

// ===== Page 2: lines =====
header(40, "Page 2: lines", "Compare Split dashed lines, Outline thick lines, Cut covered areas and Remove duplicates on and off.");

// "Outline thick lines" turns lines 0.2 mm (0.57 pt) or wider into filled shapes.
{ const [x, y] = box(0);
  label(x, y, "11. Line widths", "Outline thick lines ON: 1 pt and wider become filled shapes of their", "real width (each dash too). 0.25 and 0.5 pt stay lines, for cutting.");
  c += `4 w [12 6] 0 d ${x + 40} ${y + 3} m ${x + 240} ${y + 3} l S [] 0 d\n`;
  small(x, y + 1, "4 pt dashed");
  [[0.25, 85], [0.5, 71], [1, 57], [3, 41], [6, 22]].forEach(([w, dy]) => {
    c += `${w} w ${x + 40} ${y + dy} m ${x + 240} ${y + dy} l S\n`;
    small(x, y + dy - 2, `${w} pt`);
  });
  c += `1 w\n`; }

{ const [x, y] = box(1);
  label(x, y, "12. Line ends and corners", "Outline thick lines ON: flat, round and square ends, and sharp, round", "and bevelled corners keep their shape in the outline.");
  [[0, 15], [1, 45], [2, 75]].forEach(([cap, dy], i) => {
    c += `10 w ${cap} J ${x + 15} ${y + dy} m ${x + 65} ${y + dy} l S\n`;
    small(x + 75, y + dy - 2, ["flat", "round", "square"][i]);
  });
  [[0, 105], [1, 160], [2, 215]].forEach(([join, ox], i) => {
    c += `0 J 8 w ${join} j ${x + ox} ${y + 15} m ${x + ox + 12} ${y + 75} l ${x + ox + 24} ${y + 15} l S\n`;
    small(x + ox - 4, y + 2, ["sharp", "round", "bevel"][i]);
  });
  c += `0 j 0 J 1 w\n`; }

{ const [x, y] = box(2);
  label(x, y, "13. Dashed lines", "Split dashed lines ON: each dash is its own line, so it cuts as a dash.", "OFF: each is one solid line (laser software ignores dash patterns).");
  [["[6 4] 0", "6 on, 4 off", 75], ["[2 2] 0", "2 on, 2 off", 55], ["[10 3 2 3] 0", "dash-dot", 35]].forEach(([d, s, dy]) => {
    c += `1 w ${d} d ${x + 60} ${y + dy} m ${x + 240} ${y + dy} l S [] 0 d\n`;
    small(x, y + dy - 2, s);
  });
  c += `1 w [8 4] 0 d ${x + 60} ${y + 12} m ${x + 120} ${y + 26} ${x + 180} ${y - 2} ${x + 240} ${y + 12} c S [] 0 d\n`;
  small(x, y + 10, "dashed curve"); }

{ const [x, y] = box(3);
  label(x, y, "14. Line colours", "By colour: each colour on its own layer (red, green, blue, black).", "Vectors layer set: all lines and shapes on that one layer.");
  [[RED, 75], [GREEN, 55], [BLUE, 35], [BLACK, 15]].forEach(([rgb, dy]) => {
    c += `${rgb} RG 2 w ${x} ${y + dy} m ${x + 240} ${y + dy} l S\n`;
  });
  c += `0 G 1 w\n`; }

// Lines over a fill: lines don't cut, unless they are outlined first.
{ const [x, y] = box(4);
  label(x, y, "15. Lines on a filled panel", "Cut covered areas ON: lines don't cut the panel. With Outline thick", "lines ON too, the 6 pt line cuts a channel; the 0.5 pt line stays a line.");
  c += `${PANEL} rg ${x} ${y} 240 80 re f 0 g\n`;
  c += `0.5 w ${x + 15} ${y + 15} m ${x + 225} ${y + 65} l S\n`;
  c += `6 w ${x + 15} ${y + 65} m ${x + 225} ${y + 15} l S 1 w\n`; }

// Filled shapes with a thick outline: outlined, the outline becomes its own ring above the fill.
{ const [x, y] = box(5);
  label(x, y, "16. Shapes with a thick outline", "Outline thick lines ON: the 5 pt outline becomes a ring of its own,", "on top of the fill. Off: one shape, outline as a thin line.");
  c += `5 w ${BLUE} RG ${GREEN} rg ${circle(x + 70, y + 42, 35)}B\n`;
  c += `${ORANGE} rg ${RED} RG ${x + 140} ${y + 10} 80 65 re B 0 G 0 g 1 w\n`; }

// Duplicates: a drawing program's loop can draw the same line several times in one place.
{ const [x, y] = box(6);
  label(x, y, "17. Duplicate lines", "Remove duplicates ON: the green line, drawn 3 times in one place, comes", "in once. The see-through blue line, drawn twice, stays twice (it's darker).");
  for (let k = 0; k < 3; k++) c += `${GREEN} RG 2 w ${x + 20} ${y + 60} m ${x + 220} ${y + 60} l S\n`;
  for (let k = 0; k < 2; k++) c += `q /GS1 gs ${BLUE} RG 2 w ${x + 20} ${y + 25} m ${x + 220} ${y + 25} l S Q\n`;
  c += `0 G 1 w\n`; }
endPage();

// ===== Page 3: fills, text on fills, and photos =====
header(40, "Page 3: fills, text on fills, and photos", "Compare Cut covered areas and Order layers on and off, and the layer pickers.");

{ const [x, y] = box(0);
  label(x, y, "18. Filled shapes", "A solid square, and a ring with a hole.", "Both come in filled; the hole stays open.");
  c += `0 g ${x + 10} ${y + 5} 80 80 re f\n`;
  c += `${circle(x + 170, y + 45, 40)}${circle(x + 170, y + 45, 20)}f*\n`; }

// Stacking: painted green, then orange, then blue (layers C03, C05, C01: blue is on top but has the
// lowest layer number, so ordering by number puts it underneath).
{ const [x, y] = box(1);
  label(x, y, "19. Overlapping fills", "Painted green, then orange, then blue (on top). Order layers keeps", "blue on top when opened; Cut covered areas removes the overlaps.");
  c += `${GREEN} rg ${x + 20} ${y + 5} 100 80 re f\n`;
  c += `${ORANGE} rg ${circle(x + 130, y + 45, 42)}f\n`;
  c += `${BLUE} rg ${x + 150} ${y + 5} m ${x + 230} ${y + 5} l ${x + 190} ${y + 88} l h f 0 g\n`; }

{ const [x, y] = box(2);
  label(x, y, "20. Transparency", "The blue square is 50% see-through over the red one. Laser software", "draws it solid; Cut covered areas cuts it out of the red square.");
  c += `${RED} rg ${x + 40} ${y + 10} 90 70 re f\n`;
  c += `q /GS1 gs ${BLUE} rg ${x + 100} ${y} 90 70 re f Q 0 g\n`; }

// Text on a filled panel: knockout cuts the letters out of the panel; stacking decides
// whether the text is visible (panel light grey -> C08, text black -> C00).
{ const [x, y] = box(3);
  label(x, y, "21. Text on a filled panel", "Cut covered areas ON: the letters are cut out of the grey panel.", "Order layers ON: the text (C00) is drawn above the panel (C08).");
  c += `${PANEL} rg ${x} ${y} 240 80 re f\n`;
  c += `0 g BT /F2 30 Tf ${x + 22} ${y + 40} Td (ENGRAVE) Tj ET\n`;
  c += `BT /F1 12 Tf ${x + 22} ${y + 18} Td (Text over a filled shape) Tj ET\n`; }

{ const [x, y] = box(4);
  label(x, y, "22. Colour fade", "A blue-to-yellow fade (a PDF shading).", "It comes in as a picture, on the images layer.");
  c += `q ${x} ${y} 240 80 re W n 1 0 0 1 ${x} ${y} cm /Sh1 sh Q\n`; }

{ const [x, y] = box(5), a = Math.PI / 6;
  label(x, y, "23. Photos: straight, turned and mirrored", "The same photo three times: as is, turned 30 degrees, and mirrored.", "Each keeps its pixels; turning and mirroring are kept as placement.");
  photo(72, 48, x, y + 20);
  c += `q ${(66 * Math.cos(a)).toFixed(3)} ${(66 * Math.sin(a)).toFixed(3)} ${(-44 * Math.sin(a)).toFixed(3)} ${(44 * Math.cos(a)).toFixed(3)} ${x + 112} ${y + 8} cm /Im1 Do Q\n`;
  photo(-72, 48, x + 240, y + 20); }

// A business card at true size (85 x 55 mm): a wood-grain picture edge to edge, with a logo and text
// on it. Knockout cuts the logo and text out of the photo (its mask).
{ const [x] = box(6), y = 120, w = 85 * 72 / 25.4, h = 55 * 72 / 25.4;
  label(x, 200, "24. Business card: a picture with a logo and text on it", "Cut covered areas ON: the logo and text are cut out of the wood picture,", "so it isn't engraved under them. True size: 85 x 55 mm.");
  c += `q ${w} 0 0 ${h} ${x} ${y} cm /Im2 Do Q
`;
  c += `${ORANGE} rg ${x + 12} ${y + h - 52} 40 40 re f
`;
  c += `0 g BT /F2 18 Tf ${x + 17} ${y + h - 39} Td (SC) Tj ET
`;
  c += `BT /F2 18 Tf ${x + 12} ${y + 58} Td (SAM CARTER) Tj ET
`;
  c += `BT /F1 10 Tf ${x + 12} ${y + 42} Td (Laser cutting & engraving) Tj ET
`;
  c += `BT /F1 9 Tf ${x + 12} ${y + 14} Td (sam@example.com    01234 567890) Tj ET
`; }
endPage();

// ===== Page 4: cropping and PDF features =====
header(40, "Page 4: cropping, true size and PDF features", "Compare Crop hidden and off-page artwork on and off.");

{ const [x, y] = box(0), cx = x + 120, cy = y + 42;
  label(x, y, "25. Lines cropped to a circle", "A grid cropped to the red circle (a PDF clipping path). Crop ON: the", "lines are cut at the circle. OFF: the whole grid comes in.");
  c += `q ${circle(cx, cy, 40)}W n 0 G 1 w
`;
  for (let i = 0; i <= 16; i++) c += `${x + i * 15} ${y} m ${x + i * 15} ${y + 85} l S
`;
  for (let j = 0; j <= 5; j++) c += `${x} ${y + j * 17} m ${x + 240} ${y + j * 17} l S
`;
  c += `Q ${RED} RG 1.5 w ${circle(cx, cy, 40)}S 0 G 1 w
`; }

// Photo cropped to a shape, with a frame: crop + mask + outline together.
{ const [x, y] = box(1);
  label(x, y, "26. Photo cropped to a circle, with a frame", "The photo is cut to the circle with a mask (Crop on or off).", "Outline thick lines ON: the 4 pt frame becomes a ring.");
  c += `q ${circle(x + 60, y + 42, 40)}W n 135 0 0 90 ${x} ${y - 3} cm /Im1 Do Q
`;
  c += `4 w ${RED} RG ${circle(x + 60, y + 42, 40)}S 0 G 1 w
`; }

{ const [x, y] = box(2);
  label(x, y, "27. Photo cropped to a ring and a star", "Cropping shapes with a hole and with points. The whole photo is", "kept, with a mask that shows only the cropped part.");
  c += `q ${circle(x + 50, y + 42, 40)}${circle(x + 50, y + 42, 18)}W* n 135 0 0 90 ${x - 17} ${y - 3} cm /Im1 Do Q
`;
  const star = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 18 : 42, a = Math.PI / 2 + i * Math.PI / 5;
    return `${(x + 170 + r * Math.cos(a)).toFixed(2)} ${(y + 40 + r * Math.sin(a)).toFixed(2)} ${i ? "l" : "m"}`;
  }).join(" ");
  c += `q ${star} h W n 135 0 0 90 ${x + 102} ${y - 5} cm /Im1 Do Q
`; }

{ const [x, y] = box(3);
  label(x, y, "28. Hidden PDF layer", "A circle, and a red cross on a PDF layer that is hidden when the", "file opens. The cross is left out, as a PDF viewer does.");
  c += `1 w ${circle(x + 60, y + 45, 35)}S
`;
  c += `/OC /OC1 BDC 3 w ${RED} RG ${x + 140} ${y + 10} m ${x + 220} ${y + 80} l ${x + 140} ${y + 80} m ${x + 220} ${y + 10} l S 0 G 1 w EMC
`; }

// True size: a 100 x 50 mm rectangle and a 100 mm ruler in millimetres, in thin (cut) lines.
{ const [x] = box(4), MM = 72 / 25.4, rx = x, ry = 285, ruler = 262;
  label(x, 340, "29. True size", "Measure in your software: the rectangle is exactly 100 x 50 mm and", "the ruler 100 mm long, with a tick every millimetre.");
  c += `0.5 w 0 G ${rx} ${ry} ${100 * MM} ${50 * MM} re S
`;
  c += `0 g BT /F2 16 Tf ${rx + 100} ${ry + 75} Td (100 x 50 mm) Tj ET
`;
  for (let mm = 0; mm <= 100; mm++) {
    const tx = rx + mm * MM, len = mm % 10 === 0 ? 9 : mm % 5 === 0 ? 6 : 3;
    c += `${tx.toFixed(3)} ${ruler} m ${tx.toFixed(3)} ${ruler + len} l S
`;
    if (mm % 10 === 0) small(tx - (mm ? 3 : 1.5), ruler - 9, String(mm / 10));
  }
  c += `${rx} ${ruler} m ${rx + 100 * MM} ${ruler} l S 1 w
`;
  small(rx + 100 * MM + 6, ruler - 9, "cm"); }

// Content outside the page: runs off the bottom of the page, into the next page's top margin when
// not cut (page 5 keeps its header on the right).
{ const [x, y] = box(8);
  label(x, y, "30. Artwork running off the page", "A blue L that runs off the bottom of the page. Crop ON: it ends at", "the page edge. OFF: it comes in whole, into page 5's top margin.");
  c += `${BLUE} RG 3 w ${x + 20} ${y + 80} m ${x + 20} -60 l ${x + 200} -60 l S 0 G 1 w
`; }

// Reviewer's comments: a keyring design (page content), with a red box around it and a note, added
// as PDF annotations (each with its own appearance, as PDF tools write them).
const [ax, ay] = box(9);
{ label(ax, ay, "31. Reviewer's comments (PDF annotations)", "The red box and the note were added with a PDF reader's comment tools.", "They sit on top of the page, not in it, and come in like page content.");
  c += `0.5 w 0 G ${ax + 20} ${ay + 15} 100 50 re S ${circle(ax + 35, ay + 40, 6)}S
`;
  c += `0 g BT /F2 12 Tf ${ax + 50} ${ay + 35} Td (KEYRING) Tj ET 1 w
`; }
const appearance = (w, h, data) => add(stream(`/Type /XObject /Subtype /Form /BBox [0 0 ${w} ${h}] /Resources << /Font << /F1 ${ref(font)} >> >>`, data));
const squareAp = appearance(120, 70, "1 0 0 RG 1.5 w 1 1 118 68 re S");
const noteAp = appearance(98, 40, "1 0 0 rg BT /F1 10 Tf 4 24 Td (Make the hole) Tj 0 -13 Td (1 mm bigger?) Tj ET");
const annots = [
  add(`<< /Type /Annot /Subtype /Square /Rect [${ax + 10} ${ay + 5} ${ax + 130} ${ay + 75}] /C [1 0 0] /Contents (Check the hole) /AP << /N ${ref(squareAp)} >> >>`),
  add(`<< /Type /Annot /Subtype /FreeText /Rect [${ax + 138} ${ay + 30} ${ax + 236} ${ay + 70}] /Contents (Make the hole 1 mm bigger?) /DA (1 0 0 rg /Helv 10 Tf) /AP << /N ${ref(noteAp)} >> >>`),
];
endPage(`/Annots [${annots.map(ref).join(" ")}] `);

// ===== Page 5: one design (panel, photo, text, line) painted in eight different orders =====
header(320, "Page 5: stacking orders", "The same panel, photo, text and line in every box,",
  "painted in a different order (listed bottom to top).");
const PARTS = {
  panel: (x, y) => { c += `${PANEL5} rg ${x} ${y} 150 85 re f 0 g\n`; },
  photo: (x, y) => photo(120, 64, x + 80, y + 12),
  text: (x, y) => { c += `${RED} rg BT /F2 26 Tf ${x + 14} ${y + 34} Td (LAYERS) Tj ET 0 g\n`; },
  line: (x, y) => { c += `${BLUE} RG 6 w ${x + 8} ${y + 80} m ${x + 236} ${y + 6} l S 0 G 1 w\n`; },
};
const ORDERS = [
  [["panel", "photo", "text", "line"], "Everything visible: the usual order."],
  [["panel", "text", "photo", "line"], "The photo hides the end of the text."],
  [["panel", "photo", "line", "text"], "The text is on top of the line."],
  [["panel", "line", "photo", "text"], "The photo hides the middle of the line."],
  [["photo", "panel", "text", "line"], "The panel hides the left of the photo."],
  [["text", "photo", "panel", "line"], "The panel hides the text and part of the photo."],
  [["line", "text", "photo", "panel"], "The panel, on top, hides the left half."],
  [["photo", "text", "line", "panel"], "The panel hides the text completely."],
];
ORDERS.forEach(([order, note], i) => {
  const [x, y] = box(i);
  const title = order.map((p, j) => (j ? p : p[0].toUpperCase() + p.slice(1))).join(", ");
  label(x, y, `${31 + i}. ${title}`, note);
  for (const p of order) PARTS[p](x, y);
});
{ const [x, y] = box(8);
  label(x, y, "What to compare", "In the PDF each box has its own order. A laser project stacks by layer, one order for all boxes:");
  small(x, y + 85, "Cut covered areas OFF: one order per pair of layers, so some boxes show parts the PDF hides.");
  small(x, y + 75, "Cut covered areas ON (text as shapes): what each box hides is cut away, so every box looks and");
  small(x, y + 66, "engraves as in the PDF. Editable text can't be cut, so hidden editable text still shows.");
  small(x, y + 54, "The photo is on the images layer, the panel on C04 (used only here), the text on C02, the line on C01."); }
endPage();

const pagesId = objs.length + pages.length + 1;
const res = `/Resources << /Font << /F1 ${ref(font)} /F2 ${ref(fontB)} /F3 ${ref(fontM)} ${moreFonts} >> /XObject << /Im1 ${ref(image)} /Im2 ${ref(woodImage)} >> ` +
  `/Shading << /Sh1 ${ref(shading)} >> /ExtGState << /GS1 ${ref(gsHalf)} >> /Properties << /OC1 ${ref(ocg)} >> >>`;
const kids = pages.map(({ contents, extra }) =>
  add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 842] /Contents ${ref(contents)} ${res} ${extra}>>`));
add(`<< /Type /Pages /Kids [${kids.map(ref).join(" ")}] /Count ${kids.length} >>`);
if (objs.length !== pagesId) throw new Error("pages id mismatch");
const cat = add(`<< /Type /Catalog /Pages ${ref(pagesId)} /OCProperties << /OCGs [${ref(ocg)}] /D << /OFF [${ref(ocg)}] >> >> >>`);

let out = "%PDF-1.5\n%\xE2\xE3\xCF\xD3\n";
const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
const xref = out.length;
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
out += `trailer\n<< /Size ${objs.length + 1} /Root ${ref(cat)} >>\nstartxref\n${xref}\n%%EOF\n`;
// Embed the rarely installed fonts on page 1 (subset), with MuPDF.
const GF = "https://github.com/google/fonts/raw/main/ofl/";
const EMBED = { E1: ["Monoton", "monoton/Monoton-Regular.ttf"], E2: ["Pirata One", "pirataone/PirataOne-Regular.ttf"],
  E3: ["UnifrakturMaguntia", "unifrakturmaguntia/UnifrakturMaguntia-Book.ttf"] };
const pdf = mupdf.Document.openDocument(Buffer.from(out, "latin1"), "application/pdf");
const fontDict = pdf.findPage(0).get("Resources").get("Font");
for (const [key, [name, file]] of Object.entries(EMBED)) {
  const r = await fetch(GF + file);
  if (!r.ok) throw new Error(`font download failed: ${file} (${r.status})`);
  fontDict.put(key, pdf.addSimpleFont(new mupdf.Font(name, new Uint8Array(await r.arrayBuffer())), "Latin"));
}
pdf.subsetFonts();
const bytes = pdf.saveToBuffer("garbage=compact,compress").asUint8Array();
fs.writeFileSync(new URL("features.pdf", import.meta.url), bytes);
fs.writeFileSync(new URL("../public/demo/features.pdf", import.meta.url), bytes); // the site's Demo PDF
