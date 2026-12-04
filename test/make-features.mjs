// Writes test/features.pdf, and the same file as public/demo/features.pdf (the site's Demo PDF): a 3-page PDF. Page 1 holds the PDF features that tend to go wrong in
// PDF -> SVG -> laser software; page 2 shows what each output option changes; page 3 shows text:
// fonts, styles and the text options. Each box says what it contains and what each option changes,
// so results converted with different options can be compared side by side.
// Page 3 embeds three SIL Open Font License fonts, downloaded from the google/fonts repo at run time,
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

const shading = add(`<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [40 425 280 425] /Extend [true true]
  /Function << /FunctionType 2 /Domain [0 1] /C0 [0.1 0.3 0.9] /C1 [1 0.85 0.1] /N 1 >> >>`);
const gsHalf = add("<< /Type /ExtGState /ca 0.5 /CA 0.5 >>");
const ocg = add("<< /Type /OCG /Name (Hidden layer) >>");

// --- page 1 layout: 2 columns x 6 rows of 240x90 boxes ---
const COL = [40, 320], ROW = [680, 550, 420, 290, 160, 30];
let c = "";
const label = (x, y, title, expect) => {
  c += `0 g BT /F2 11 Tf ${x} ${y + 104} Td (${esc(title)}) Tj ET\n`;
  c += `0.35 g BT /F1 8 Tf ${x} ${y + 94} Td (${esc(expect)}) Tj ET 0 g\n`;
};
const circle = (cx, cy, r) => {
  const k = 0.5523 * r;
  return `${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c ` +
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c ` +
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c h `;
};

// 1. Photo
{ const [x, y] = [COL[0], ROW[0]];
  label(x, y, "1. Photo (embedded image)", "A colour bitmap with a dark disc.");
  c += `q 135 0 0 90 ${x} ${y} cm /Im1 Do Q\n`; }

// 2. Clipped grid
{ const [x, y] = [COL[1], ROW[0]], cx = x + 120, cy = y + 45;
  label(x, y, "2. Clipping path", "A grid clipped to the red circle: outside it, the grid is hidden.");
  c += `q ${circle(cx, cy, 42)}W n 0 0 0 RG 1 w\n`;
  for (let i = 0; i <= 16; i++) c += `${x + i * 15} ${y} m ${x + i * 15} ${y + 90} l S\n`;
  for (let j = 0; j <= 6; j++) c += `${x} ${y + j * 15} m ${x + 240} ${y + j * 15} l S\n`;
  c += `Q 1 0 0 RG 1.5 w ${circle(cx, cy, 42)}S 0 G\n`; }

// 3. Gradient
{ const [x, y] = [COL[0], ROW[1]];
  label(x, y, "3. Gradient (shading)", "A blue-to-yellow fade (a PDF shading).");
  c += `q ${x} ${y} 240 80 re W n /Sh1 sh Q\n`; }

// 4. Dashed + thick lines
{ const [x, y] = [COL[1], ROW[1]];
  label(x, y, "4. Dashed and thick lines", "Top: dashed 6/4. Middle: 1pt. Bottom: 8pt thick.");
  c += `1 w [6 4] 0 d ${x} ${y + 70} m ${x + 240} ${y + 70} l S [] 0 d\n`;
  c += `1 w ${x} ${y + 45} m ${x + 240} ${y + 45} l S\n`;
  c += `8 w ${x} ${y + 15} m ${x + 240} ${y + 15} l S 1 w\n`; }

// 5. Colours
{ const [x, y] = [COL[0], ROW[2]];
  label(x, y, "5. Stroke colours", "Red, green, blue and black lines.");
  [["1 0 0", 75], ["0 0.6 0", 55], ["0 0 1", 35], ["0 0 0", 15]].forEach(([rgb, dy]) =>
    c += `${rgb} RG 2 w ${x} ${y + dy} m ${x + 240} ${y + dy} l S\n`);
  c += `0 G 1 w\n`; }

// 6. Transparency
{ const [x, y] = [COL[1], ROW[2]];
  label(x, y, "6. Transparency", "Blue square is 50% see-through over the red one.");
  c += `1 0 0 rg ${x + 40} ${y + 10} 90 70 re f\n`;
  c += `q /GS1 gs 0 0 1 rg ${x + 100} ${y} 90 70 re f Q 0 g\n`; }

// 7. Rotated and mirrored photo (text is all on page 3)
{ const [x, y] = [COL[0], ROW[3]], a = Math.PI / 6;
  label(x, y, "7. Rotated and mirrored photo", "The photo from box 1, turned 30 degrees (left) and mirrored (right).");
  c += `q ${(80 * Math.cos(a)).toFixed(3)} ${(80 * Math.sin(a)).toFixed(3)} ${(-53 * Math.sin(a)).toFixed(3)} ${(53 * Math.cos(a)).toFixed(3)} ${x + 35} ${y + 2} cm /Im1 Do Q\n`;
  c += `q -110 0 0 73 ${x + 240} ${y + 8} cm /Im1 Do Q\n`; }

// 8. Filled shapes
{ const [x, y] = [COL[1], ROW[3]];
  label(x, y, "8. Filled shapes", "A solid square, and a ring with a hole.");
  c += `0 g ${x + 10} ${y + 5} 80 80 re f\n`;
  c += `${circle(x + 170, y + 45, 40)}${circle(x + 170, y + 45, 20)}f*\n`; }

// 9. Annotation (placed via /Annots below; just the label and a target box here)
{ const [x, y] = [COL[0], ROW[4]];
  label(x, y, "9. Annotation (comment box)", "The red box with text is a PDF comment (annotation), not page content.");
  c += `0.8 G 0.5 w ${x} ${y} 240 90 re S 0 G 1 w\n`; }

// 10. Hidden layer
{ const [x, y] = [COL[1], ROW[4]];
  label(x, y, "10. Hidden layer", "A circle, and a red cross on a PDF layer that is hidden when the file opens.");
  c += `1 w ${circle(x + 60, y + 45, 35)}S\n`;
  c += `/OC /OC1 BDC 3 w 1 0 0 RG ${x + 140} ${y + 10} m ${x + 220} ${y + 80} l ${x + 140} ${y + 80} m ${x + 220} ${y + 10} l S 0 G 1 w EMC\n`; }

// 11. Content outside the page
{ const [x, y] = [COL[0], ROW[5]];
  label(x, y, "11. Content outside the page", "A blue L that runs off the bottom of the page.");
  c += `0 0 1 RG 3 w ${x + 20} ${y + 80} m ${x + 20} -60 l ${x + 200} -60 l S 0 G 1 w\n`; }

// 12. Note
{ const [x, y] = [COL[1], ROW[5]];
  c += `0 g BT /F2 11 Tf ${x} ${y + 104} Td (Page 2 is below this page.) Tj ET\n`;
  c += `0.35 g BT /F1 8 Tf ${x} ${y + 94} Td (The PDF shows nothing of page 1 below its bottom edge.) Tj ET 0 g\n`; }

const contents1 = add(stream("", c));

// Annotation with its own appearance stream (most PDF tools write one)
const apData = `1 0 0 RG 2 w 2 2 236 86 re S 1 0 0 rg BT /F1 12 Tf 10 50 Td (Annotation text) Tj ET`;
const ap = add(stream(`/Type /XObject /Subtype /Form /BBox [0 0 240 90] /Resources << /Font << /F1 ${ref(font)} >> >>`, apData));
const r9 = [COL[0], ROW[4], COL[0] + 240, ROW[4] + 90];
const annot = add(`<< /Type /Annot /Subtype /Square /Rect [${r9.join(" ")}] /C [1 0 0] /Contents (Annotation text) /AP << /N ${ref(ap)} >> >>`);

// --- page 2: the output options, one box each, so results with different options can be compared
// side by side. Labels say what each option changes. The top strip stays empty: page 1's test 11
// would show up there if off-page content weren't cut. ---
c = "";
const ROW2 = [620, 480, 340, 200, 60];
c += `0 g BT /F2 14 Tf 320 800 Td (Page 2: output options) Tj ET\n`;
c += `0.35 g BT /F1 8 Tf 320 788 Td (Compare results with each option on and off.) Tj ET\n`;
c += `0.35 g BT /F1 8 Tf 320 778 Td (Page 1's blue L ends at page 1's edge, so in the PDF none of it shows here.) Tj ET 0 g\n`;
const small = (x, y, s) => { c += `0.35 g BT /F1 7 Tf ${x} ${y} Td (${esc(s)}) Tj ET 0 g\n`; };
const label2 = (x, y, title, l1, l2 = "") => {
  c += `0 g BT /F2 11 Tf ${x} ${y + 118} Td (${esc(title)}) Tj ET\n`;
  c += `0.35 g BT /F1 8 Tf ${x} ${y + 107} Td (${esc(l1)}) Tj ET\n`;
  if (l2) c += `0.35 g BT /F1 8 Tf ${x} ${y + 97} Td (${esc(l2)}) Tj ET\n`;
  c += `0 g\n`;
};

// 12. Line widths: "Outline thick lines" turns lines 0.2 mm (0.57 pt) or wider into filled shapes.
{ const [x, y] = [COL[0], ROW2[0]];
  label2(x, y, "12. Line widths", "Outline thick lines ON: 1 pt and wider become filled shapes of their", "real width (each dash too). 0.25 and 0.5 pt stay lines, for cutting.");
  c += `4 w [12 6] 0 d ${x + 40} ${y + 3} m ${x + 240} ${y + 3} l S [] 0 d
`;
  small(x, y + 1, "4 pt dashed");
  [[0.25, 85], [0.5, 71], [1, 57], [3, 41], [6, 22]].forEach(([w, dy]) => {
    c += `${w} w ${x + 40} ${y + dy} m ${x + 240} ${y + dy} l S\n`;
    small(x, y + dy - 2, `${w} pt`);
  });
  c += `1 w\n`; }

// 13. Caps, joins, dashes: the outline follows each line's own ends and corners.
{ const [x, y] = [COL[1], ROW2[0]];
  label2(x, y, "13. Line ends and corners", "Outline thick lines ON: flat, round and square ends, and sharp, round", "and bevelled corners keep their shape in the outline.");
  [[0, 15], [1, 45], [2, 75]].forEach(([cap, dy], i) => {
    c += `10 w ${cap} J ${x + 15} ${y + dy} m ${x + 65} ${y + dy} l S\n`;
    small(x + 75, y + dy - 2, ["flat", "round", "square"][i]);
  });
  [[0, 105], [1, 160], [2, 215]].forEach(([join, ox], i) => {
    c += `0 J 8 w ${join} j ${x + ox} ${y + 15} m ${x + ox + 12} ${y + 75} l ${x + ox + 24} ${y + 15} l S\n`;
    small(x + ox - 4, y + 2, ["sharp", "round", "bevel"][i]);
  });
  c += `0 j 0 J 1 w\n`; }

// 14. Text on a filled panel: knockout cuts the letters out of the panel; stacking decides
// whether the text is visible (panel grey -> layer C08, text black -> C00).
{ const [x, y] = [COL[0], ROW2[1]];
  label2(x, y, "14. Text on a filled panel", "Cut covered areas ON: the letters are cut out of the grey panel.", "Import: the panel (C08) can hide the text (C00). Use a high Text layer.");
  c += `0.706 g ${x} ${y} 240 80 re f\n`;
  c += `0 g BT /F2 30 Tf ${x + 22} ${y + 40} Td (ENGRAVE) Tj ET\n`;
  c += `BT /F1 12 Tf ${x + 22} ${y + 18} Td (Text over a filled shape) Tj ET\n`; }

// 15. Photo with shapes and text on it: knockout cuts them out of the photo (its mask).
{ const [x, y] = [COL[1], ROW2[1]];
  label2(x, y, "15. Photo with a badge and text on it", "Cut covered areas ON: the badge and text are cut out of the photo.", "Import: a photo is drawn above all vector layers, hiding them.");
  c += `q 160 0 0 80 ${x} ${y} cm /Im1 Do Q\n`;
  c += `0 g ${circle(x + 140, y + 62, 16)}f\n`;
  c += `1 1 1 rg BT /F2 16 Tf ${x + 8} ${y + 8} Td (PHOTO CAPTION) Tj ET 0 g\n`; }

// 16. Stacking: painted green, then orange, then blue (layers C11, C05, C01: layer numbers in the
// opposite order to the painting, so ordering by number puts green on top).
{ const [x, y] = [COL[0], ROW2[2]];
  label2(x, y, "16. Overlapping fills", "Painted green, then orange, then blue (on top). Order layers keeps", "blue on top when opened; Cut covered areas removes the overlaps.");
  c += `0 0.627 0 rg ${x + 20} ${y + 5} 100 80 re f\n`;
  c += `1 0.5 0 rg ${circle(x + 130, y + 45, 42)}f\n`;
  c += `0 0 1 rg ${x + 150} ${y + 5} m ${x + 230} ${y + 5} l ${x + 190} ${y + 88} l h f 0 g\n`; }

// 17. Text in several colours: "Text layer" puts it all on one layer.
{ const [x, y] = [COL[1], ROW2[2]];
  label2(x, y, "17. Text in several colours", "By colour: each colour on its own layer. Text layer set: all text", "on that one layer. Keep text editable: retype it in LightBurn.");
  [["1 0 0", "Red text", 62], ["0 0.878 0", "Green text", 38], ["0 0 1", "Blue text", 14]].forEach(([rgb, s, dy]) =>
    c += `${rgb} rg BT /F2 20 Tf ${x + 10} ${y + dy} Td (${s}) Tj ET\n`);
  c += `0 g BT /F1 14 Tf ${x + 140} ${y + 38} Td (Black text) Tj ET\n`; }

// 18. Lines over a fill: lines don't cut, unless they are outlined first.
{ const [x, y] = [COL[0], ROW2[3]];
  label2(x, y, "18. Lines on a filled panel", "Cut covered areas ON: lines don't cut the panel. With Outline thick", "lines ON too, the 6 pt line cuts a channel; the 0.5 pt line stays a line.");
  c += `1 0.859 0.4 rg ${x} ${y} 240 80 re f 0 g\n`;
  c += `0.5 w ${x + 15} ${y + 15} m ${x + 225} ${y + 65} l S\n`;
  c += `6 w ${x + 15} ${y + 65} m ${x + 225} ${y + 15} l S 1 w\n`; }

// 19. Filled shapes with a thick outline: outlined, the outline becomes its own ring above the fill.
{ const [x, y] = [COL[1], ROW2[3]];
  label2(x, y, "19. Shape with a thick outline", "Outline thick lines ON: the 5 pt outline becomes a ring of its own,", "on top of the fill. Off: one shape, outline as a thin line.");
  c += `5 w 0 0 0.627 RG 0.55 0.84 0.55 rg ${circle(x + 70, y + 42, 35)}B\n`;
  c += `0.31 0.43 0.89 rg 1 0 0 RG ${x + 140} ${y + 10} 80 65 re B 0 G 0 g 1 w\n`; }

// 20. Photo cropped to a shape, with a frame: crop + mask + outline together.
{ const [x, y] = [COL[0], ROW2[4]];
  label2(x, y, "20. Photo cropped to a circle, with a frame", "Crop ON: the photo is cut to the circle (a mask in the project).", "Outline thick lines ON: the 4 pt frame becomes a ring.");
  c += `q ${circle(x + 60, y + 42, 40)}W n 135 0 0 90 ${x} ${y - 3} cm /Im1 Do Q\n`;
  c += `4 w 0.63 0 0 RG ${circle(x + 60, y + 42, 40)}S 0 G 1 w\n`; }

// 21. Everything stacked: panel, photo, text, line.
{ const [x, y] = [COL[1], ROW2[4]];
  label2(x, y, "21. All together", "A panel, a photo on it, text and a thick line on top. Try every", "combination: each option changes something here.");
  c += `0.706 g ${x} ${y} 240 85 re f\n`;
  c += `q 110 0 0 70 ${x + 10} ${y + 8} cm /Im1 Do Q\n`;
  c += `1 0 0 rg BT /F2 18 Tf ${x + 60} ${y + 38} Td (LAYERED) Tj ET\n`;
  c += `0 0 1 RG 6 w ${x + 5} ${y + 80} m ${x + 235} ${y + 5} l S 0 G 0 g 1 w\n`; }

const contents2 = add(stream("", c));

// --- page 3: text. Compare Keep text editable off and on; with it on, also Reflow text and
// Outline missing fonts. /F3 is Courier (every glyph 0.6 em); /F4-/F12 are the other standard fonts;
// /E1-/E3 are embedded fonts, added after the file is written (see the end). ---
c = "";
c += `0 g BT /F2 14 Tf 40 800 Td (Page 3: text) Tj ET\n`;
c += `0.35 g BT /F1 8 Tf 40 788 Td (Compare Keep text editable off and on; with it on, also Reflow text and Outline missing fonts.) Tj ET\n`;
c += `0.35 g BT /F1 8 Tf 40 778 Td (Text kept editable is set by the receiving software, in the fonts installed on that computer.) Tj ET 0 g\n`;
const t3 = (font, size, x, y, s, extra = "") => { c += `BT /${font} ${size} Tf ${extra} ${x} ${y} Td (${esc(s)}) Tj ET\n`; };

// 22. Plain text (was box 7 on page 1).
{ const [x, y] = [COL[0], ROW2[0]];
  label2(x, y, "22. Text: outlined or editable", "Editable OFF: the letters become shapes that look like the PDF.", "Editable ON: text you can retype, set in a font from your computer.");
  t3("F2", 30, x, y + 50, "Hello 123");
  t3("F1", 12, x, y + 22, "Small text: The quick brown fox."); }

// 23. Standard fonts: not embedded; every app uses its own equivalent.
{ const [x, y] = [COL[1], ROW2[0]];
  label2(x, y, "23. Standard PDF fonts (not embedded)", "The PDF names Helvetica, Times and Courier without including them.", "Editable ON: they are set in Arial, Times New Roman and Courier New.");
  t3("F1", 14, x, y + 62, "Helvetica: quick brown fox");
  t3("F4", 14, x, y + 38, "Times: quick brown fox");
  t3("F3", 14, x, y + 14, "Courier: quick brown fox"); }

// 24. Embedded fonts almost nobody has installed.
{ const [x, y] = [COL[0], ROW2[1]];
  label2(x, y, "24. Fonts few computers have", "Embedded in the PDF. Editable ON: another font is used unless installed;", "Outline missing fonts ON: just these become shapes.");
  t3("E1", 20, x, y + 60, "Monoton 123");
  t3("E2", 22, x, y + 33, "Pirata One 123");
  t3("E3", 22, x, y + 6, "UnifrakturMaguntia"); }

// 25. Bold and italic, mixed in one line.
{ const [x, y] = [COL[1], ROW2[1]];
  label2(x, y, "25. Bold and italic", "Regular, bold, italic and bold italic. Editable ON: some SVG imports", "show italic upright (LightBurn 2.2 does); bold comes through.");
  [["F1", "F2", "F5", "F6", 62], ["F4", "F7", "F8", "F9", 38], ["F3", "F10", "F11", "F12", 14]].forEach(([r, bo, it, bi, dy]) =>
    c += `BT /${r} 13 Tf ${x} ${y + dy} Td (Regular ) Tj /${bo} 13 Tf (Bold ) Tj /${it} 13 Tf (Italic ) Tj /${bi} 13 Tf (Bold italic) Tj ET\n`); }

// 26. Text effects drawn by the PDF itself: outline only, fill and outline, raised and lowered,
// stretched and squeezed, and turned.
{ const [x, y] = [COL[0], ROW2[2]];
  label2(x, y, "26. Text effects", "Outline only, fill and outline, raised and lowered, stretched,", "squeezed and turned. Compare each with text editable on and off.");
  t3("F2", 15, x, y + 64, "Outline only", "0 0 1 RG 0.6 w 1 Tr");
  t3("F2", 15, x, y + 40, "Fill + outline", "1 0.8 0 rg 1 0 0 RG 1 w 2 Tr");
  c += "0 g 0 G 1 w\n";
  c += `BT 0 Tr /F1 14 Tf ${x} ${y + 14} Td (E = mc) Tj 6 Ts /F1 9 Tf (2) Tj 0 Ts /F1 14 Tf (   H) Tj -3 Ts /F1 9 Tf (2) Tj 0 Ts /F1 14 Tf (O) Tj ET\n`;
  t3("F1", 13, x + 125, y + 64, "Stretched", "0 Tr 150 Tz");
  t3("F1", 13, x + 125, y + 40, "Squeezed text", "0 Tr 60 Tz");
  c += `BT 0 Tr 100 Tz /F1 13 Tf 0.940 0.342 -0.342 0.940 ${x + 150} ${y + 2} Tm (Turned 20) Tj ET\n`; }

// 27. Invisible text (render mode 3), as on a scanned page made searchable.
{ const [x, y] = [COL[1], ROW2[2]];
  label2(x, y, "27. Invisible text", "A picture with invisible text over it, as on a scanned page made", "searchable. In the PDF only the picture and this caption show.");
  c += `q 160 0 0 80 ${x} ${y} cm /Im1 Do Q\n`;
  t3("F1", 14, x + 8, y + 34, "Searchable hidden words", "3 Tr");
  c += "BT 0 Tr ET\n"; }

// 28. Letter-spaced heading (character spacing Tc).
{ const [x, y] = [COL[0], ROW2[3]];
  label2(x, y, "28. Letter-spaced heading", "Reflow OFF: the wide spacing is kept. Reflow ON: the letters close up", "to the font's normal spacing.");
  c += `BT /F2 18 Tf 6 Tc ${x + 5} ${y + 50} Td (SPACED OUT) Tj 0 Tc ET
`;
  c += `BT /F1 11 Tf 3 Tc ${x + 5} ${y + 20} Td (letter-spaced small text) Tj 0 Tc ET
`; }

// 29. Justified paragraph (word spacing Tw). Courier: every glyph is 0.6 em, so the stretch is exact.
{ const [x, y] = [COL[1], ROW2[3]], size = 9, width = 235;
  label2(x, y, "29. Justified paragraph", "Reflow OFF: the right edge stays straight. Reflow ON: the stretched", "spaces go back to normal and the right edge goes ragged.");
  const lines = ["Justified text has a straight right", "edge, because the spaces between the", "words are stretched on each line to", "fill it. Reflow keeps only the start", "of each line."];
  lines.forEach((s, i) => {
    const spaces = s.split(" ").length - 1, last = i === lines.length - 1;
    const tw = last ? 0 : (width - s.length * 0.6 * size) / spaces;
    c += `BT /F3 ${size} Tf ${tw.toFixed(3)} Tw ${x} ${y + 78 - i * 15} Td (${esc(s)}) Tj 0 Tw ET
`;
  }); }

// 30. Columns: each row is one text object, moved to each column with Td. A gap over 2 em starts a
// new piece, so the columns stay put.
{ const [x, y] = [COL[0], ROW2[4]];
  label2(x, y, "30. Text in columns", "Each row is one line of text with wide gaps. Reflow ON or OFF: the", "columns stay lined up (a gap wider than 2 letters starts a new piece).");
  [["Item", "Qty", "Price", "F2"], ["Coaster", "12", "4.50", "F1"], ["Keyring", "40", "2.00", "F1"], ["Sign", "1", "35.00", "F1"]].forEach(([a, b, p, fnt], i) =>
    c += `BT /${fnt} 11 Tf ${x + 5} ${y + 72 - i * 20} Td (${a}) Tj 110 0 Td (${b}) Tj 60 0 Td (${p}) Tj ET
`); }

// 31. A plain line, to retype: shows why Reflow is on by default.
{ const [x, y] = [COL[1], ROW2[4]];
  label2(x, y, "31. Plain text to edit", "Looks the same either way. In LightBurn, Reflow OFF: one text object", "per letter. Reflow ON: one per line; retype a word and the rest moves.");
  c += `BT /F1 14 Tf ${x + 5} ${y + 55} Td (Change one word in this line.) Tj ET
`;
  c += `BT /F2 14 Tf ${x + 5} ${y + 25} Td (Bold line to edit, too.) Tj ET
`; }

const contents3 = add(stream("", c));

const pagesId = objs.length + 4; // after pages 1, 2 and 3
const res = `/Resources << /Font << /F1 ${ref(font)} /F2 ${ref(fontB)} /F3 ${ref(fontM)} ${moreFonts} >> /XObject << /Im1 ${ref(image)} >> ` +
  `/Shading << /Sh1 ${ref(shading)} >> /ExtGState << /GS1 ${ref(gsHalf)} >> /Properties << /OC1 ${ref(ocg)} >> >>`;
const p1 = add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 842] /Contents ${ref(contents1)} ${res} /Annots [${ref(annot)}] >>`);
const p2 = add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 842] /Contents ${ref(contents2)} ${res} >>`);
const p3 = add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 842] /Contents ${ref(contents3)} ${res} >>`);
add(`<< /Type /Pages /Kids [${ref(p1)} ${ref(p2)} ${ref(p3)}] /Count 3 >>`);
if (objs.length !== pagesId) throw new Error("pages id mismatch");
const cat = add(`<< /Type /Catalog /Pages ${ref(pagesId)} /OCProperties << /OCGs [${ref(ocg)}] /D << /OFF [${ref(ocg)}] >> >> >>`);

let out = "%PDF-1.5\n%\xE2\xE3\xCF\xD3\n";
const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
const xref = out.length;
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
out += `trailer\n<< /Size ${objs.length + 1} /Root ${ref(cat)} >>\nstartxref\n${xref}\n%%EOF\n`;
// Embed the rarely installed fonts on page 3 (subset), with MuPDF.
const GF = "https://github.com/google/fonts/raw/main/ofl/";
const EMBED = { E1: ["Monoton", "monoton/Monoton-Regular.ttf"], E2: ["Pirata One", "pirataone/PirataOne-Regular.ttf"],
  E3: ["UnifrakturMaguntia", "unifrakturmaguntia/UnifrakturMaguntia-Book.ttf"] };
const pdf = mupdf.Document.openDocument(Buffer.from(out, "latin1"), "application/pdf");
const fontDict = pdf.findPage(2).get("Resources").get("Font");
for (const [key, [name, file]] of Object.entries(EMBED)) {
  const r = await fetch(GF + file);
  if (!r.ok) throw new Error(`font download failed: ${file} (${r.status})`);
  fontDict.put(key, pdf.addSimpleFont(new mupdf.Font(name, new Uint8Array(await r.arrayBuffer())), "Latin"));
}
pdf.subsetFonts();
const bytes = pdf.saveToBuffer("garbage=compact,compress").asUint8Array();
fs.writeFileSync(new URL("features.pdf", import.meta.url), bytes);
fs.writeFileSync(new URL("../public/demo/features.pdf", import.meta.url), bytes); // the site's Demo PDF
