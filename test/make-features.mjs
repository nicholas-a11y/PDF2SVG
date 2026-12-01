// Writes test/features.pdf: a 2-page PDF exercising the PDF features that tend to go wrong
// in PDF -> SVG -> laser software. Each box is labelled with what a correct result looks like.
import fs from "fs";

const objs = [];
const add = (s) => (objs.push(s), objs.length);
const ref = (id) => `${id} 0 R`;
const stream = (dict, data) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);

// --- shared resources ---
const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const fontB = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

// 96x64 RGB photo-like bitmap (smooth colour field with a dark disc), uncompressed
const IW = 96, IH = 64;
let px = "";
for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) {
  const d = Math.hypot(x - 60, y - 30) < 16;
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
  label(x, y, "1. Photo (embedded image)", "Should appear as a bitmap, not vectors.");
  c += `q 135 0 0 90 ${x} ${y} cm /Im1 Do Q\n`; }

// 2. Clipped grid
{ const [x, y] = [COL[1], ROW[0]], cx = x + 120, cy = y + 45;
  label(x, y, "2. Clipping path", "Grid should only be visible inside the red circle.");
  c += `q ${circle(cx, cy, 42)}W n 0 0 0 RG 1 w\n`;
  for (let i = 0; i <= 16; i++) c += `${x + i * 15} ${y} m ${x + i * 15} ${y + 90} l S\n`;
  for (let j = 0; j <= 6; j++) c += `${x} ${y + j * 15} m ${x + 240} ${y + j * 15} l S\n`;
  c += `Q 1 0 0 RG 1.5 w ${circle(cx, cy, 42)}S 0 G\n`; }

// 3. Gradient
{ const [x, y] = [COL[0], ROW[1]];
  label(x, y, "3. Gradient (shading)", "Blue-to-yellow fade. Likely becomes a bitmap.");
  c += `q ${x} ${y} 240 80 re W n /Sh1 sh Q\n`; }

// 4. Dashed + thick lines
{ const [x, y] = [COL[1], ROW[1]];
  label(x, y, "4. Dashed and thick lines", "Top: dashed 6/4. Middle: 1pt. Bottom: 8pt thick.");
  c += `1 w [6 4] 0 d ${x} ${y + 70} m ${x + 240} ${y + 70} l S [] 0 d\n`;
  c += `1 w ${x} ${y + 45} m ${x + 240} ${y + 45} l S\n`;
  c += `8 w ${x} ${y + 15} m ${x + 240} ${y + 15} l S 1 w\n`; }

// 5. Colours
{ const [x, y] = [COL[0], ROW[2]];
  label(x, y, "5. Stroke colours", "Red, green, blue, black lines -> separate LightBurn layers.");
  [["1 0 0", 75], ["0 0.6 0", 55], ["0 0 1", 35], ["0 0 0", 15]].forEach(([rgb, dy]) =>
    c += `${rgb} RG 2 w ${x} ${y + dy} m ${x + 240} ${y + dy} l S\n`);
  c += `0 G 1 w\n`; }

// 6. Transparency
{ const [x, y] = [COL[1], ROW[2]];
  label(x, y, "6. Transparency", "Blue square is 50% see-through over the red one.");
  c += `1 0 0 rg ${x + 40} ${y + 10} 90 70 re f\n`;
  c += `q /GS1 gs 0 0 1 rg ${x + 100} ${y} 90 70 re f Q 0 g\n`; }

// 7. Text
{ const [x, y] = [COL[0], ROW[3]];
  label(x, y, "7. Text", "Should become outlines (not editable text).");
  c += `BT /F2 30 Tf ${x} ${y + 45} Td (Hello 123) Tj ET\n`;
  c += `BT /F1 12 Tf ${x} ${y + 20} Td (Small text: The quick brown fox.) Tj ET\n`; }

// 8. Filled shapes
{ const [x, y] = [COL[1], ROW[3]];
  label(x, y, "8. Filled shapes", "Solid square, and a ring (hole should stay a hole).");
  c += `0 g ${x + 10} ${y + 5} 80 80 re f\n`;
  c += `${circle(x + 170, y + 45, 40)}${circle(x + 170, y + 45, 20)}f*\n`; }

// 9. Annotation (placed via /Annots below; just the label and a target box here)
{ const [x, y] = [COL[0], ROW[4]];
  label(x, y, "9. Annotation (comment box)", "Red box with text is a PDF comment, not page content.");
  c += `0.8 G 0.5 w ${x} ${y} 240 90 re S 0 G 1 w\n`; }

// 10. Hidden layer
{ const [x, y] = [COL[1], ROW[4]];
  label(x, y, "10. Hidden layer", "Only the circle should appear. A cross is on a hidden layer.");
  c += `1 w ${circle(x + 60, y + 45, 35)}S\n`;
  c += `/OC /OC1 BDC 3 w 1 0 0 RG ${x + 140} ${y + 10} m ${x + 220} ${y + 80} l ${x + 140} ${y + 80} m ${x + 220} ${y + 10} l S 0 G 1 w EMC\n`; }

// 11. Content outside the page
{ const [x, y] = [COL[0], ROW[5]];
  label(x, y, "11. Content outside the page", "Blue L runs off the bottom edge; should be cut at the edge.");
  c += `0 0 1 RG 3 w ${x + 20} ${y + 80} m ${x + 20} -60 l ${x + 200} -60 l S 0 G 1 w\n`; }

// 12. Note
{ const [x, y] = [COL[1], ROW[5]];
  c += `0 g BT /F2 11 Tf ${x} ${y + 104} Td (Page 2 is below this page.) Tj ET\n`;
  c += `0.35 g BT /F1 8 Tf ${x} ${y + 94} Td (Nothing from page 1 should cross into it.) Tj ET 0 g\n`; }

const contents1 = add(stream("", c));

// Annotation with its own appearance stream (most PDF tools write one)
const apData = `1 0 0 RG 2 w 2 2 236 86 re S 1 0 0 rg BT /F1 12 Tf 10 50 Td (Annotation text) Tj ET`;
const ap = add(stream(`/Type /XObject /Subtype /Form /BBox [0 0 240 90] /Resources << /Font << /F1 ${ref(font)} >> >>`, apData));
const r9 = [COL[0], ROW[4], COL[0] + 240, ROW[4] + 90];
const annot = add(`<< /Type /Annot /Subtype /Square /Rect [${r9.join(" ")}] /C [1 0 0] /Contents (Annotation text) /AP << /N ${ref(ap)} >> >>`);

// --- page 2 ---
const c2 = `0 g BT /F2 14 Tf 40 250 Td (Page 2) Tj ET\n` +
  `0.35 g BT /F1 9 Tf 40 234 Td (If the blue line from page 1, test 11, shows up here, content outside pages is not being cut off.) Tj ET 0 g\n` +
  `0.5 w 30 30 535 180 re S`;
const contents2 = add(stream("", c2));

const pagesId = objs.length + 3; // after page 1, page 2
const res = `/Resources << /Font << /F1 ${ref(font)} /F2 ${ref(fontB)} >> /XObject << /Im1 ${ref(image)} >> ` +
  `/Shading << /Sh1 ${ref(shading)} >> /ExtGState << /GS1 ${ref(gsHalf)} >> /Properties << /OC1 ${ref(ocg)} >> >>`;
const p1 = add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 842] /Contents ${ref(contents1)} ${res} /Annots [${ref(annot)}] >>`);
const p2 = add(`<< /Type /Page /Parent ${ref(pagesId)} /MediaBox [0 0 595 300] /Contents ${ref(contents2)} ${res} >>`);
add(`<< /Type /Pages /Kids [${ref(p1)} ${ref(p2)}] /Count 2 >>`);
if (objs.length !== pagesId) throw new Error("pages id mismatch");
const cat = add(`<< /Type /Catalog /Pages ${ref(pagesId)} /OCProperties << /OCGs [${ref(ocg)}] /D << /OFF [${ref(ocg)}] >> >> >>`);

let out = "%PDF-1.5\n%\xE2\xE3\xCF\xD3\n";
const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
const xref = out.length;
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
out += `trailer\n<< /Size ${objs.length + 1} /Root ${ref(cat)} >>\nstartxref\n${xref}\n%%EOF\n`;
fs.writeFileSync(new URL("features.pdf", import.meta.url), out, "latin1");
