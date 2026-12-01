// Writes test/multipage.pdf: 3 pages of different sizes (one with a non-zero MediaBox origin),
// each with a border box and "Page N" text, to check vertical stacking.
import fs from "fs";
const pages = [
  { box: [0, 0, 595, 842] },      // A4 portrait
  { box: [0, 0, 792, 612] },      // Letter landscape
  { box: [50, 50, 350, 200] },    // small, offset origin
];
const objs = [];
const add = (s) => (objs.push(s), objs.length);
const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const pageIds = [];
const pagesId = objs.length + 1 + pages.length * 2;
pages.forEach(({ box: [x0, y0, x1, y1] }, i) => {
  const c = `2 w ${x0 + 10} ${y0 + 10} ${x1 - x0 - 20} ${y1 - y0 - 20} re S BT /F1 36 Tf ${x0 + 30} ${y0 + 40} Td (Page ${i + 1}) Tj ET`;
  const cs = add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [${x0} ${y0} ${x1} ${y1}] /Contents ${cs} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`));
});
add(`<< /Type /Pages /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] /Count ${pages.length} >>`);
const cat = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
let out = "%PDF-1.4\n";
const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
const xref = out.length;
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
fs.writeFileSync(new URL("multipage.pdf", import.meta.url), out);
