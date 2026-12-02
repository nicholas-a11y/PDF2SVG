// Writes test/fonts.pdf: one A4 page of text in many fonts and styles, to check text output.
//  - The standard PDF fonts (Helvetica, Times, Courier in regular/bold/italic) are NOT embedded,
//    so every app substitutes its own equivalent.
//  - Three unusual display fonts ARE embedded (subset). Almost nobody has them installed, so with
//    "Convert text to outlines" off, the laser software has to substitute something else.
//  - A mixed-style line and a table check how "Reflow text" splits runs.
// The unusual fonts are SIL Open Font License fonts, downloaded from the google/fonts repo at run time.
// Needs the mupdf devDependency (npm install).
import fs from "fs";
import * as mupdf from "mupdf";

const GF = "https://github.com/google/fonts/raw/main/ofl/";
const EMBEDDED = [
  ["Monoton", "monoton/Monoton-Regular.ttf"],
  ["Pirata One", "pirataone/PirataOne-Regular.ttf"],
  ["UnifrakturMaguntia", "unifrakturmaguntia/UnifrakturMaguntia-Book.ttf"],
];
const STANDARD = [
  "Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique",
  "Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic",
  "Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique",
];

const doc = new mupdf.PDFDocument();
const fonts = doc.newDictionary();
let n = 0;
const res = {}; // display name -> resource name

for (const name of STANDARD) {
  const f = doc.newDictionary();
  f.put("Type", doc.newName("Font"));
  f.put("Subtype", doc.newName("Type1"));
  f.put("BaseFont", doc.newName(name));
  f.put("Encoding", doc.newName("WinAnsiEncoding"));
  fonts.put(res[name] = `F${++n}`, doc.addObject(f));
}
for (const [name, path] of EMBEDDED) {
  const r = await fetch(GF + path);
  if (!r.ok) throw new Error(`download failed: ${path} (${r.status})`);
  const font = new mupdf.Font(name, new Uint8Array(await r.arrayBuffer()));
  fonts.put(res[name] = `F${++n}`, doc.addSimpleFont(font, "Latin"));
}

const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);
let c = "";
let y = 800;
const text = (font, size, x, s, gray = 0) =>
  (c += `${gray} g BT /${res[font]} ${size} Tf ${x} ${y} Td (${esc(s)}) Tj ET\n`);
const label = (s) => { text("Helvetica", 8, 40, s, 0.4); y -= 20; };

text("Helvetica-Bold", 16, 40, "Fonts test"); y -= 16;
text("Helvetica", 9, 40, "Standard fonts are not embedded. The three display fonts at the bottom are embedded and rarely installed.", 0.4);
y -= 30;

label("Standard PDF fonts (not embedded; apps substitute Arial / Times New Roman / Courier New or similar)");
for (const name of STANDARD) { text(name, 12, 40, `${name}: The quick brown fox jumps over the lazy dog 0123`); y -= 18; }
y -= 10;

label("Mixed styles in one line");
c += `0 g BT /${res.Helvetica} 14 Tf 40 ${y} Td (Normal text, ) Tj /${res["Helvetica-Bold"]} 14 Tf (bold words, ) Tj ` +
  `/${res["Helvetica-Oblique"]} 14 Tf (italic words, ) Tj /${res["Times-Roman"]} 14 Tf (and a serif finish.) Tj ET\n`;
y -= 34;

label("Table: columns positioned in one text block (Reflow should keep each column in place)");
c += `0 g BT /${res.Courier} 12 Tf 40 ${y} Td (Item) Tj 200 0 Td (Qty) Tj 100 0 Td (Price) Tj ET\n`; y -= 18;
for (const [item, q, p] of [["Birch plywood 3mm", "12", "48.00"], ["Clear acrylic 5mm", "4", "36.50"]]) {
  c += `0 g BT /${res.Helvetica} 12 Tf 40 ${y} Td (${item}) Tj 200 0 Td (${q}) Tj 100 0 Td (${p}) Tj ET\n`; y -= 18;
}
y -= 16;

label("Unusual embedded fonts (OFL; almost nobody has these installed)");
for (const [name] of EMBEDDED) {
  y -= 8;
  text(name, 26, 40, "Quick brown fox 123"); y -= 14;
  text("Helvetica", 8, 40, `^ ${name}`, 0.4); y -= 26;
}

doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, (() => {
  const r = doc.newDictionary(); r.put("Font", fonts); return r;
})(), c));
doc.subsetFonts();
const buf = doc.saveToBuffer("garbage=compact,compress");
fs.writeFileSync(new URL("fonts.pdf", import.meta.url), buf.asUint8Array());
console.log("wrote test/fonts.pdf", buf.getLength(), "bytes");
