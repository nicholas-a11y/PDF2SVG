// LightBurn SVG import probes: what LightBurn reads and uses from SVG.
//
// Each probe tests ONE SVG feature and sits in its own cell of a grid on a 200 x 280 mm page
// (1 user unit = 1 mm). Every page has a frame (the page border) and a filled 6 mm square in the
// top-left corner, so score.mjs can line the imported .lbrn2 up with the page whatever position,
// scale or Y direction LightBurn uses. Labels sit in a strip at the bottom of each cell and are
// ignored when scoring.
//
// `expect` describes what a FAITHFUL import looks like. Checks (all optional):
//   count  - number of leaf shapes (groups flattened)
//   bbox   - [x0, y0, x1, y1] in page mm, tolerance `tol` (default 0.35 mm)
//   color  - stroke/layer colour the shape should land on (matched to LightBurn's palette)
//   none   - nothing should be imported (invisible content)
//   text   - { str, family, bold, italic, size } for Text shapes
//   closed - whether the (single) path should be closed
//   type   - expected LightBurn shape type of every leaf, e.g. "Bitmap" or "Text"
// `note` explains what is being tested and how to read a failure.

export const PAGE = { w: 200, h: 280 };
const GRID = { x0: 4, y0: 14, cw: 48, ch: 44, cols: 4, rows: 6 };
export const LABEL_STRIP = 8; // mm at the bottom of every cell reserved for the label

// Content box of cell n (0-based, row-major): 40 x 30 mm.
export function cell(n) {
  const col = n % GRID.cols, row = Math.floor(n / GRID.cols);
  const x = GRID.x0 + col * GRID.cw, y = GRID.y0 + row * GRID.ch;
  return { cell: [x, y, x + GRID.cw, y + GRID.ch], x: x + 4, y: y + 3, w: 40, h: 30, cx: x + 24, cy: y + 18, lx: x + 2, ly: y + GRID.ch - 3 };
}

const r = (n) => +n.toFixed(4);
const S = 'fill="none" stroke="#000" stroke-width="0.3"';

/* ---------- 01 geometry ---------- */

const geometry = [
  { id: "G01", title: "rect", note: "Plain <rect>.",
    draw: (b) => `<rect x="${b.x + 5}" y="${b.y + 5}" width="30" height="20" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G02", title: "rounded rect (rx)", note: "Corner radius 4 mm should survive (LightBurn Rect has Cr).",
    draw: (b) => `<rect x="${b.x + 5}" y="${b.y + 5}" width="30" height="20" rx="4" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G03", title: "circle", note: "<circle> r = 12.",
    draw: (b) => `<circle cx="${b.cx}" cy="${b.cy}" r="12" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.cx - 12, b.cy - 12, b.cx + 12, b.cy + 12] }) },
  { id: "G04", title: "ellipse", note: "<ellipse> 16 x 10.",
    draw: (b) => `<ellipse cx="${b.cx}" cy="${b.cy}" rx="16" ry="10" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.cx - 16, b.cy - 10, b.cx + 16, b.cy + 10] }) },
  { id: "G05", title: "line", note: "<line>, open.",
    draw: (b) => `<line x1="${b.x + 5}" y1="${b.y + 5}" x2="${b.x + 35}" y2="${b.y + 25}" ${S}/>`,
    expect: (b) => ({ count: 1, closed: false, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G06", title: "polyline", note: "<polyline> zigzag, open.",
    draw: (b) => `<polyline points="${b.x + 5},${b.y + 25} ${b.x + 15},${b.y + 5} ${b.x + 25},${b.y + 25} ${b.x + 35},${b.y + 5}" ${S}/>`,
    expect: (b) => ({ count: 1, closed: false, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G07", title: "polygon", note: "<polygon> triangle, closed.",
    draw: (b) => `<polygon points="${b.x + 5},${b.y + 25} ${b.cx},${b.y + 5} ${b.x + 35},${b.y + 25}" ${S}/>`,
    expect: (b) => ({ count: 1, closed: true, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G08", title: "path M L Z", note: "Absolute path commands.",
    draw: (b) => `<path d="M${b.x + 5} ${b.y + 5} L${b.x + 35} ${b.y + 5} L${b.x + 20} ${b.y + 25} Z" ${S}/>`,
    expect: (b) => ({ count: 1, closed: true, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G09", title: "path cubic C", note: "Cubic curve; its peak is 0.75 x the control height (15 mm).",
    draw: (b) => `<path d="M${b.x + 5} ${b.y + 25} C${b.x + 5} ${b.y + 5} ${b.x + 35} ${b.y + 5} ${b.x + 35} ${b.y + 25}" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 10, b.x + 35, b.y + 25] }) },
  { id: "G10", title: "path quadratic Q", note: "Quadratic curve; its peak is 0.5 x the control height (10 mm).",
    draw: (b) => `<path d="M${b.x + 5} ${b.y + 25} Q${b.cx} ${b.y + 5} ${b.x + 35} ${b.y + 25}" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 15, b.x + 35, b.y + 25] }) },
  { id: "G11", title: "path arc A", note: "Half circle r = 12 over the top (sweep-flag 1).",
    draw: (b) => `<path d="M${b.cx - 12} ${b.cy + 6} A12 12 0 0 1 ${b.cx + 12} ${b.cy + 6}" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.cx - 12, b.cy - 6, b.cx + 12, b.cy + 6] }) },
  { id: "G12", title: "relative cmds m h v z", note: "Lower-case relative commands making a 30 x 20 rectangle.",
    draw: (b) => `<path d="m${b.x + 5} ${b.y + 5}h30v20h-30z" ${S}/>`,
    expect: (b) => ({ count: 1, closed: true, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G13", title: "hole, evenodd", note: "Filled square with a square hole (fill-rule evenodd). Check fill preview: hole should be empty.",
    draw: (b) => `<path fill-rule="evenodd" fill="#000" d="M${b.x + 5} ${b.y + 3}h30v24h-30z M${b.x + 13} ${b.y + 10}h14v10h-14z"/>`,
    expect: (b) => ({ bbox: [b.x + 5, b.y + 3, b.x + 35, b.y + 27] }) },
  { id: "G14", title: "no hole, nonzero", note: "Same shape, both squares clockwise, fill-rule nonzero: SVG shows a SOLID square. LightBurn fills even-odd, so a hole here is a mismatch (check fill preview).",
    draw: (b) => `<path fill-rule="nonzero" fill="#000" d="M${b.x + 5} ${b.y + 3}h30v24h-30z M${b.x + 13} ${b.y + 10}h14v10h-14z"/>`,
    expect: (b) => ({ bbox: [b.x + 5, b.y + 3, b.x + 35, b.y + 27] }) },
  { id: "G15", title: "transform translate", note: "",
    draw: (b) => `<rect width="30" height="20" transform="translate(${b.x + 5} ${b.y + 5})" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G16", title: "transform rotate", note: "20 x 10 rect rotated 45 degrees about its centre.",
    draw: (b) => `<rect x="${b.cx - 10}" y="${b.cy - 5}" width="20" height="10" transform="rotate(45 ${b.cx} ${b.cy})" ${S}/>`,
    expect: (b) => { const e = 15 * Math.SQRT1_2; return { count: 1, bbox: [b.cx - e, b.cy - e, b.cx + e, b.cy + e] }; } },
  { id: "G17", title: "transform scale", note: "10 x 10 rect scaled (3, 2).",
    draw: (b) => `<rect width="10" height="10" transform="translate(${b.x + 5} ${b.y + 5}) scale(3 2)" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G18", title: "transform skewX", note: "20 x 10 rect skewed 30 degrees.",
    draw: (b) => `<rect width="20" height="10" transform="translate(${b.x + 5} ${b.y + 10}) skewX(30)" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 10, r(b.x + 25 + 10 * Math.tan(Math.PI / 6)), b.y + 20] }) },
  { id: "G19", title: "transform matrix()", note: "20 x 12 rect with matrix(1.5 0 0 1.5 e f).",
    draw: (b) => `<rect width="20" height="12" transform="matrix(1.5 0 0 1.5 ${b.x + 5} ${b.y + 5})" ${S}/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 23] }) },
  { id: "G20", title: "nested group transforms", note: "Three nested <g> transforms.",
    draw: (b) => `<g transform="translate(${b.x} ${b.y})"><g transform="translate(5 5)"><g transform="scale(2)"><rect width="15" height="10" ${S.replace("0.3", "0.15")}/></g></g></g>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G21", title: "<use> of a def", note: "Shape defined in <defs>, placed with <use xlink:href x y>.",
    draw: (b) => `<defs><rect id="g21" width="30" height="20" ${S}/></defs><use xlink:href="#g21" x="${b.x + 5}" y="${b.y + 5}"/>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G22", title: "nested <svg> viewBox", note: "Inner <svg> 30 x 20 mm with viewBox 0 0 300 200.",
    draw: (b) => `<svg x="${b.x + 5}" y="${b.y + 5}" width="30" height="20" viewBox="0 0 300 200"><rect width="300" height="200" fill="none" stroke="#000" stroke-width="3"/></svg>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G23", title: "open U path", note: "Open path must stay open (no closing segment added).",
    draw: (b) => `<path d="M${b.x + 5} ${b.y + 5} L${b.x + 5} ${b.y + 25} L${b.x + 35} ${b.y + 25} L${b.x + 35} ${b.y + 5}" ${S}/>`,
    expect: (b) => ({ count: 1, closed: false, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "G24", title: "tiny circles 0.05-1 mm", note: "Five circles, radius 0.05, 0.1, 0.2, 0.5, 1 mm. None should be dropped.",
    draw: (b) => [0.05, 0.1, 0.2, 0.5, 1].map((rr, i) => `<circle cx="${b.x + 6 + i * 7}" cy="${b.cy}" r="${rr}" fill="none" stroke="#000" stroke-width="0.02"/>`).join(""),
    expect: (b) => ({ count: 5, bbox: [b.x + 6 - 0.05, b.cy - 1, b.x + 34 + 1, b.cy + 1] }) },
];

/* ---------- 02 styles & colour ---------- */

const box = (b, extra) => `<rect x="${b.x + 5}" y="${b.y + 5}" width="30" height="20" ${extra}/>`;
const boxBB = (b) => [b.x + 5, b.y + 5, b.x + 35, b.y + 25];
const styles = [
  { id: "S01", title: "stroke red, no fill", draw: (b) => box(b, 'fill="none" stroke="#FF0000"'), expect: (b) => ({ count: 1, color: "#FF0000", bbox: boxBB(b) }) },
  { id: "S02", title: "fill blue, no stroke", draw: (b) => box(b, 'fill="#0000FF" stroke="none"'), expect: (b) => ({ count: 1, color: "#0000FF", bbox: boxBB(b) }) },
  { id: "S03", title: "fill blue + stroke red", note: "Which colour decides the layer? (Shows LightBurn's rule; red = stroke wins.)",
    draw: (b) => box(b, 'fill="#0000FF" stroke="#FF0000"'), expect: (b) => ({ count: 1, color: "#FF0000", bbox: boxBB(b) }) },
  { id: "S04", title: "style=\"stroke:…\"", draw: (b) => box(b, 'style="fill:none;stroke:#00E000"'), expect: (b) => ({ count: 1, color: "#00E000" }) },
  { id: "S05", title: "CSS class in <style>", css: ".s05{fill:none;stroke:#FF00FF}", draw: (b) => box(b, 'class="s05"'), expect: (b) => ({ count: 1, color: "#FF00FF" }) },
  { id: "S06", title: "short hex #f80", draw: (b) => box(b, 'fill="none" stroke="#f80"'), expect: (b) => ({ count: 1, color: "#FF8800" }) },
  { id: "S07", title: "rgb(0,224,224)", draw: (b) => box(b, 'fill="none" stroke="rgb(0,224,224)"'), expect: (b) => ({ count: 1, color: "#00E0E0" }) },
  { id: "S08", title: "named colour olive", draw: (b) => box(b, 'fill="none" stroke="olive"'), expect: (b) => ({ count: 1, color: "#808000" }) },
  { id: "S09", title: "hsl(120,100%,25%)", draw: (b) => box(b, 'fill="none" stroke="hsl(120,100%,25%)"'), expect: (b) => ({ count: 1, color: "#008000" }) },
  { id: "S10", title: "off-palette #123456", note: "Shows which layer an arbitrary colour snaps to.", draw: (b) => box(b, 'fill="none" stroke="#123456"'), expect: (b) => ({ count: 1, color: "#123456" }) },
  { id: "S11", title: "stroke-width 3", note: "A faithful outline of a 3 mm stroke would be 3 mm bigger; LightBurn keeps centrelines only.",
    draw: (b) => box(b, 'fill="none" stroke="#000" stroke-width="3"'), expect: (b) => ({ count: 1, bbox: boxBB(b) }) },
  { id: "S12", title: "fill none + stroke none", note: "Invisible: nothing should import.", draw: (b) => box(b, 'fill="none" stroke="none"'), expect: () => ({ none: true }) },
  { id: "S13", title: "display:none", note: "Hidden: nothing should import.", draw: (b) => box(b, 'fill="none" stroke="#000" style="display:none"'), expect: () => ({ none: true }) },
  { id: "S14", title: "visibility:hidden", note: "Hidden: nothing should import.", draw: (b) => box(b, 'fill="none" stroke="#000" visibility="hidden"'), expect: () => ({ none: true }) },
  { id: "S15", title: "opacity 0", note: "Fully transparent: nothing should import.", draw: (b) => box(b, 'fill="none" stroke="#000" opacity="0"'), expect: () => ({ none: true }) },
  { id: "S16", title: "opacity 0.5", note: "Visible, half transparent. LightBurn has no opacity; it should still import.", draw: (b) => box(b, 'fill="none" stroke="#000" opacity="0.5"'), expect: (b) => ({ count: 1, color: "#000000" }) },
  { id: "S17", title: "currentColor", draw: (b) => `<g color="#FF0000">${box(b, 'fill="none" stroke="currentColor"')}</g>`, expect: (b) => ({ count: 1, color: "#FF0000" }) },
  { id: "S18", title: "stroke inherited from <g>", draw: (b) => `<g stroke="#0000FF" fill="none">${box(b, "")}</g>`, expect: (b) => ({ count: 1, color: "#0000FF" }) },
  { id: "S19", title: "style overrides attribute", note: "stroke=\"red\" attribute, style=\"stroke:blue\": style wins.", draw: (b) => box(b, 'fill="none" stroke="#FF0000" style="stroke:#0000FF"'), expect: (b) => ({ count: 1, color: "#0000FF" }) },
  { id: "S20", title: "CSS #id beats .class", css: ".s20{stroke:#FF0000}#s20{stroke:#0000FF}", draw: (b) => box(b, 'id="s20" class="s20" fill="none"'), expect: (b) => ({ count: 1, color: "#0000FF" }) },
  { id: "S21", title: "fill-opacity 0, stroke black", draw: (b) => box(b, 'fill="#FF0000" fill-opacity="0" stroke="#000"'), expect: (b) => ({ count: 1, color: "#000000" }) },
  { id: "S22", title: "white fill, black stroke", note: "Common in exports (white background boxes).", draw: (b) => box(b, 'fill="#FFFFFF" stroke="#000"'), expect: (b) => ({ count: 1, color: "#000000" }) },
];

/* ---------- 03 effects ---------- */

const effects = [
  { id: "E01", title: "clipPath on shape", note: "Circle r 12 clipped to its left half. Faithful: half circle.",
    draw: (b) => `<clipPath id="e01"><rect x="${b.cx - 15}" y="${b.y}" width="15" height="30"/></clipPath><circle cx="${b.cx}" cy="${b.cy}" r="12" ${S} clip-path="url(#e01)"/>`,
    expect: (b) => ({ bbox: [b.cx - 12, b.cy - 12, b.cx, b.cy + 12] }) },
  { id: "E02", title: "clipPath on group", note: "Grid of lines clipped by a circle r 12. Faithful: lines stop at the circle.",
    draw: (b) => `<clipPath id="e02"><circle cx="${b.cx}" cy="${b.cy}" r="12"/></clipPath><g clip-path="url(#e02)" ${S}>${[...Array(9)].map((_, i) => `<line x1="${b.x + i * 5}" y1="${b.y}" x2="${b.x + i * 5}" y2="${b.y + 30}"/>`).join("")}</g>`,
    expect: (b) => ({ bbox: [b.cx - 12, b.cy - 12, b.cx + 12, b.cy + 12], tol: 1.5 }) },
  { id: "E03", title: "mask", note: "Rect masked by a white circle r 12. Faithful: only the circle area shows.",
    draw: (b) => `<mask id="e03"><circle cx="${b.cx}" cy="${b.cy}" r="12" fill="#fff"/></mask><rect x="${b.x}" y="${b.y}" width="40" height="30" fill="#000" mask="url(#e03)"/>`,
    expect: (b) => ({ bbox: [b.cx - 12, b.cy - 12, b.cx + 12, b.cy + 12], tol: 1.5 }) },
  { id: "E04", title: "stroke-dasharray 4 2", note: "30 mm line, dashes 4 on 2 off. Faithful: 5 separate dashes.",
    draw: (b) => `<line x1="${b.x + 5}" y1="${b.cy}" x2="${b.x + 35}" y2="${b.cy}" ${S} stroke-dasharray="4 2"/>`,
    expect: (b) => ({ count: 5 }) },
  { id: "E05", title: "linear gradient fill", note: "Shows what LightBurn makes of a gradient (ignored, flat colour, or bitmap).",
    draw: (b) => `<linearGradient id="e05"><stop offset="0" stop-color="#0000FF"/><stop offset="1" stop-color="#FFFF00"/></linearGradient>${box(b, 'fill="url(#e05)" stroke="none"')}`,
    expect: (b) => ({ bbox: boxBB(b) }) },
  { id: "E06", title: "radial gradient fill", draw: (b) => `<radialGradient id="e06"><stop offset="0" stop-color="#FF0000"/><stop offset="1" stop-color="#000"/></radialGradient><circle cx="${b.cx}" cy="${b.cy}" r="12" fill="url(#e06)"/>`,
    expect: (b) => ({ bbox: [b.cx - 12, b.cy - 12, b.cx + 12, b.cy + 12] }) },
  { id: "E07", title: "pattern fill", note: "Rect filled with a stripe pattern. Faithful: the stripes.",
    draw: (b) => `<pattern id="e07" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="4" fill="#000"/></pattern>${box(b, 'fill="url(#e07)" stroke="none"')}`,
    expect: (b) => ({ bbox: boxBB(b) }) },
  { id: "E08", title: "filter blur", note: "Blurred rect. No vector equivalent; shows what is kept.",
    draw: (b) => `<filter id="e08"><feGaussianBlur stdDeviation="1.5"/></filter>${box(b, 'fill="#000" filter="url(#e08)"')}`,
    expect: (b) => ({ bbox: boxBB(b), tol: 5 }) },
  { id: "E09", title: "mix-blend-mode", note: "Two overlapping rects, multiply. Both should import.",
    draw: (b) => `<rect x="${b.x + 3}" y="${b.y + 3}" width="20" height="16" fill="#FF0000"/><rect x="${b.x + 15}" y="${b.y + 11}" width="20" height="16" fill="#0000FF" style="mix-blend-mode:multiply"/>`,
    expect: (b) => ({ count: 2 }) },
  { id: "E10", title: "marker-end arrow", note: "Line with an arrowhead marker. Faithful: line + arrowhead (2 shapes).",
    draw: (b) => `<marker id="e10" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="4" markerHeight="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L10 5L0 10z" fill="#000"/></marker><line x1="${b.x + 5}" y1="${b.cy}" x2="${b.x + 35}" y2="${b.cy}" ${S} marker-end="url(#e10)"/>`,
    expect: (b) => ({ count: 2, bbox: [b.x + 5, b.cy - 2, b.x + 35, b.cy + 2] }) },
  { id: "E11", title: "shape inside <a> link", note: "Link wrappers are common in web-exported SVG; the shape must still import.",
    draw: (b) => `<a href="https://example.com/">${box(b, S)}</a>`, expect: (b) => ({ count: 1, bbox: boxBB(b) }) },
  { id: "E12", title: "<foreignObject>", note: "HTML content (e.g. draw.io labels). Can't import; should be skipped without breaking the file.",
    draw: (b) => `<foreignObject x="${b.x}" y="${b.y}" width="40" height="30"><div xmlns="http://www.w3.org/1999/xhtml" style="font:5px Arial">HTML label</div></foreignObject>`,
    expect: () => ({ none: true }) },
];

/* ---------- 04 images ---------- */

// Filled in by make-probes.mjs (needs MuPDF to encode the JPEG).
export const IMAGES = { png: "", jpg: "", alpha: "", gray: "", bw: "" };
const img = (b, kind, attrs, w = 30, h = 20) =>
  `<image x="${b.x + 5}" y="${b.y + 5}" width="${w}" height="${h}" xlink:href="data:image/${kind === "jpg" ? "jpeg" : "png"};base64,${IMAGES[kind]}" ${attrs}/>`;
const images = [
  { id: "I01", title: "PNG (RGB)", draw: (b) => img(b, "png", 'preserveAspectRatio="none"'), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I02", title: "JPEG", draw: (b) => img(b, "jpg", 'preserveAspectRatio="none"'), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I03", title: "PNG with transparency", note: "Transparent areas should stay transparent (check in LightBurn).", draw: (b) => img(b, "alpha", 'preserveAspectRatio="none"'), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I04", title: "greyscale PNG", draw: (b) => img(b, "gray", 'preserveAspectRatio="none"'), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I05", title: "black & white PNG", note: "Like a scan or line art.", draw: (b) => img(b, "bw", 'preserveAspectRatio="none"'), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I06", title: "stretched (aspect none)", note: "60 x 40 px image stretched into 30 x 10 mm.", draw: (b) => img(b, "png", 'preserveAspectRatio="none"', 30, 10), expect: (b) => ({ count: 1, type: "Bitmap", bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 15] }) },
  { id: "I07", title: "aspect meet (default)", note: "60 x 40 px into a 30 x 10 box: SVG shows it 15 x 10 mm, centred.", draw: (b) => img(b, "png", "", 30, 10), expect: (b) => ({ count: 1, type: "Bitmap", bbox: [b.x + 12.5, b.y + 5, b.x + 27.5, b.y + 15] }) },
  { id: "I08", title: "rotated 30 degrees", draw: (b) => img(b, "png", `preserveAspectRatio="none" transform="rotate(30 ${b.x + 20} ${b.y + 15})"`),
    expect: (b) => { const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6), ex = 15 * c + 10 * s, ey = 15 * s + 10 * c; return { count: 1, type: "Bitmap", bbox: [b.x + 20 - ex, b.y + 15 - ey, b.x + 20 + ex, b.y + 15 + ey] }; } },
  { id: "I09", title: "external file href", note: "Links to probe-image.png next to the SVG instead of embedding it.",
    draw: (b) => `<image x="${b.x + 5}" y="${b.y + 5}" width="30" height="20" xlink:href="probe-image.png" preserveAspectRatio="none"/>`, expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I10", title: "image clipped by circle", note: "Faithful: only a circle r 10 of the image.",
    draw: (b) => `<clipPath id="i10"><circle cx="${b.x + 20}" cy="${b.y + 15}" r="10"/></clipPath>${img(b, "png", 'preserveAspectRatio="none" clip-path="url(#i10)"')}`,
    expect: (b) => ({ bbox: [b.x + 10, b.y + 5, b.x + 30, b.y + 25] }) },
  { id: "I11", title: "image opacity 0.5", draw: (b) => img(b, "png", 'preserveAspectRatio="none" opacity="0.5"'), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
  { id: "I12", title: "SVG 2 href (no xlink)", draw: (b) => img(b, "png", 'preserveAspectRatio="none"').replace("xlink:href", "href"), expect: (b) => ({ count: 1, type: "Bitmap", bbox: boxBB(b) }) },
];

/* ---------- 05 text ---------- */

const T = (b, attrs, body, y = b.cy + 2) => `<text x="${b.x + 2}" y="${y}" font-family="Arial" font-size="6" ${attrs}>${body}</text>`;
const text = [
  { id: "T01", title: "Arial, attributes", draw: (b) => T(b, "", "Abc 123"), expect: (b) => ({ count: 1, type: "Text", origins: [[b.x + 2, b.cy + 2]], text: { str: "Abc 123", family: "Arial", bold: false, italic: false, size: 6 } }) },
  { id: "T02", title: "font in style=\"\"", draw: (b) => `<text x="${b.x + 2}" y="${b.cy + 2}" style="font-family:'Times New Roman';font-size:6px">Abc 123</text>`,
    expect: () => ({ count: 1, type: "Text", text: { str: "Abc 123", family: "Times New Roman", size: 6 } }) },
  { id: "T03", title: "font from CSS class", css: ".t03{font-family:'Courier New';font-size:6px}", draw: (b) => `<text x="${b.x + 2}" y="${b.cy + 2}" class="t03">Abc 123</text>`,
    expect: () => ({ count: 1, type: "Text", text: { str: "Abc 123", family: "Courier New", size: 6 } }) },
  { id: "T04", title: "bold on <text>", draw: (b) => T(b, 'font-weight="bold"', "Bold"), expect: () => ({ count: 1, text: { str: "Bold", bold: true } }) },
  { id: "T05", title: "bold on <tspan>", draw: (b) => T(b, "", '<tspan font-weight="bold">Bold</tspan>'), expect: () => ({ count: 1, text: { str: "Bold", bold: true } }) },
  { id: "T06", title: "weight 700 on <tspan>", draw: (b) => T(b, "", '<tspan font-weight="700">Bold</tspan>'), expect: () => ({ count: 1, text: { str: "Bold", bold: true } }) },
  { id: "T07", title: "italic on <tspan>", draw: (b) => T(b, "", '<tspan font-style="italic">Italic</tspan>'), expect: () => ({ count: 1, text: { str: "Italic", italic: true } }) },
  { id: "T08", title: "font-size 4.5pt", note: "4.5pt = 6 user units (1pt = 1.333px); 6 mm here.", draw: (b) => T(b, "", "Size").replace('font-size="6"', 'font-size="4.5pt"'), expect: () => ({ count: 1, text: { str: "Size", size: 6 } }) },
  { id: "T09", title: "per-character x list", note: "What MuPDF writes without Reflow: one x per character. Faithful: one editable \"Hello\".",
    draw: (b) => `<text font-family="Arial" font-size="6" y="${b.cy + 2}"><tspan x="${[0, 4.3, 7.6, 9.0, 10.3].map((d) => r(b.x + 2 + d)).join(" ")}" y="${b.cy + 2}">Hello</tspan></text>`,
    expect: () => ({ count: 1, text: { str: "Hello" } }) },
  { id: "T10", title: "two tspans, two columns", note: "Like a table row: \"Qty\" at x+2, \"12\" at x+30. Faithful: both at their positions.",
    draw: (b) => `<text font-family="Arial" font-size="6" y="${b.cy + 2}"><tspan x="${b.x + 2}" y="${b.cy + 2}">Qty</tspan><tspan x="${b.x + 30}" y="${b.cy + 2}">12</tspan></text>`,
    expect: (b) => ({ count: 2, origins: [[b.x + 2, b.cy + 2], [b.x + 30, b.cy + 2]] }) },
  { id: "T11", title: "multi-line (dy)", note: "Three lines using <tspan x dy>.",
    draw: (b) => `<text font-family="Arial" font-size="5" x="${b.x + 2}" y="${b.y + 8}"><tspan x="${b.x + 2}">Line one</tspan><tspan x="${b.x + 2}" dy="7">Line two</tspan><tspan x="${b.x + 2}" dy="7">Line three</tspan></text>`,
    expect: (b) => ({ count: 3, origins: [[b.x + 2, b.y + 8], [b.x + 2, b.y + 15], [b.x + 2, b.y + 22]] }) },
  { id: "T12", title: "letter-spacing 1", draw: (b) => T(b, 'letter-spacing="1"', "Spaced"), expect: () => ({ count: 1, text: { str: "Spaced" } }) },
  { id: "T13", title: "text-anchor middle", note: "Centred on the cell centre line.", draw: (b) => `<text x="${b.cx}" y="${b.cy + 2}" font-family="Arial" font-size="6" text-anchor="middle">Middle</text>`,
    expect: (b) => ({ count: 1, centerX: b.cx }) },
  { id: "T14", title: "text-anchor end", note: "Ends at x = right edge - 2.", draw: (b) => `<text x="${b.x + 38}" y="${b.cy + 2}" font-family="Arial" font-size="6" text-anchor="end">End</text>`,
    expect: (b) => ({ count: 1, right: b.x + 38 }) },
  { id: "T15", title: "rotated -30 degrees", draw: (b) => `<text x="${b.x + 4}" y="${b.y + 24}" font-family="Arial" font-size="6" transform="rotate(-30 ${b.x + 4} ${b.y + 24})">Rotated</text>`,
    expect: (b) => ({ count: 1, origins: [[b.x + 4, b.y + 24]], angle: -30 }) },
  { id: "T16", title: "scaled 2 x 1", note: "Stretched horizontally.", draw: (b) => `<text font-family="Arial" font-size="6" transform="translate(${b.x + 2} ${b.cy + 2}) scale(2 1)">Wide</text>`,
    expect: (b) => ({ count: 1, bbox: [b.x + 2, b.cy - 2.5, b.x + 2 + 2 * 13.3, b.cy + 2], tol: 2 }) },
  { id: "T17", title: "textPath", note: "Text along an arc.", draw: (b) => `<path id="t17" d="M${b.x + 4} ${b.y + 26} A16 16 0 0 1 ${b.x + 36} ${b.y + 26}" fill="none"/><text font-family="Arial" font-size="5"><textPath xlink:href="#t17">On a curve path</textPath></text>`,
    expect: (b) => ({ bbox: [b.x + 4, b.y + 6, b.x + 36, b.y + 26], tol: 4 }) },
  { id: "T18", title: "uninstalled font", note: "Monoton is rarely installed. Shows the fallback.", draw: (b) => T(b, "", "Monoton").replace('font-family="Arial"', 'font-family="Monoton"'), expect: () => ({ count: 1, text: { str: "Monoton", family: "Monoton" } }) },
  { id: "T19", title: "font list fallback", note: "\"NoSuchFont, Courier New, monospace\": faithful = Courier New.", draw: (b) => T(b, "", "Fallback").replace('font-family="Arial"', `font-family="NoSuchFont, 'Courier New', monospace"`),
    expect: () => ({ count: 1, text: { str: "Fallback", family: "Courier New" } }) },
  { id: "T20", title: "generic serif", note: "font-family=\"serif\": faithful = the system serif (Times New Roman on Windows).", draw: (b) => T(b, "", "Serif").replace('font-family="Arial"', 'font-family="serif"'),
    expect: () => ({ count: 1, text: { str: "Serif", family: "Times New Roman" } }) },
  { id: "T21", title: "accents & symbols", draw: (b) => T(b, "", "Crème brûlée €5").replace('font-size="6"', 'font-size="5"'), expect: () => ({ count: 1, text: { str: "Crème brûlée €5" } }) },
  { id: "T22", title: "CJK", draw: (b) => T(b, "", "漢字かな").replace('font-family="Arial"', 'font-family="MS Gothic"'), expect: () => ({ count: 1, text: { str: "漢字かな" } }) },
  { id: "T23", title: "xml:space preserve", note: "\"A   B\" with three spaces kept.", draw: (b) => T(b, 'xml:space="preserve"', "A   B"), expect: () => ({ count: 1, text: { str: "A   B" } }) },
  { id: "T24", title: "outline text (stroke only)", draw: (b) => T(b, 'fill="none" stroke="#FF0000" stroke-width="0.1"', "Outline"), expect: () => ({ count: 1, color: "#FF0000", text: { str: "Outline" } }) },
];

/* ---------- 06 SVG 2 / CSS ---------- */

const svg2 = [
  { id: "V01", title: "<use href> (no xlink)", draw: (b) => `<defs><rect id="v01" width="30" height="20" ${S}/></defs><use href="#v01" x="${b.x + 5}" y="${b.y + 5}"/>`, expect: (b) => ({ count: 1, bbox: boxBB(b) }) },
  { id: "V02", title: "CSS variable var(--c)", css: ".v02{--c:#FF0000;stroke:var(--c);fill:none}", draw: (b) => box(b, 'class="v02"'), expect: (b) => ({ count: 1, color: "#FF0000" }) },
  { id: "V03", title: "CSS transform property", note: "style=\"transform: translate(…) rotate(90deg)\" turning a 20 x 10 rect upright.",
    draw: (b) => `<rect x="-10" y="-5" width="20" height="10" ${S} style="transform:translate(${b.cx}px,${b.cy}px) rotate(90deg)"/>`, expect: (b) => ({ count: 1, bbox: [b.cx - 5, b.cy - 10, b.cx + 5, b.cy + 10] }) },
  { id: "V04", title: "transform-origin", note: "rotate(90deg) about the rect centre via transform-origin.",
    draw: (b) => `<rect x="${b.cx - 10}" y="${b.cy - 5}" width="20" height="10" ${S} style="transform-origin:${b.cx}px ${b.cy}px;transform:rotate(90deg)"/>`, expect: (b) => ({ count: 1, bbox: [b.cx - 5, b.cy - 10, b.cx + 5, b.cy + 10] }) },
  { id: "V05", title: "% units", note: "Inner viewport 40 x 30; rect 75% x 66.667% = 30 x 20.",
    draw: (b) => `<svg x="${b.x}" y="${b.y}" width="40" height="30"><rect x="12.5%" y="16.667%" width="75%" height="66.667%" ${S}/></svg>`, expect: (b) => ({ count: 1, bbox: boxBB(b) }) },
  { id: "V06", title: "em units", note: "font-size 6; width 5em = 30, height 3.3333em = 20.",
    draw: (b) => `<rect x="${b.x + 5}" y="${b.y + 5}" width="5em" height="3.3333em" style="font-size:6px" ${S}/>`, expect: (b) => ({ count: 1, bbox: boxBB(b) }) },
  { id: "V07", title: "#RRGGBBAA colour", draw: (b) => box(b, 'fill="none" stroke="#FF0000FF"'), expect: (b) => ({ count: 1, color: "#FF0000" }) },
  { id: "V08", title: "CSS descendant selector", css: "g.v08 rect{stroke:#0000FF;fill:none}", draw: (b) => `<g class="v08">${box(b, "")}</g>`, expect: (b) => ({ count: 1, color: "#0000FF" }) },
  { id: "V09", title: "<style> in CDATA", cdata: true, css: ".v09{stroke:#FF00FF;fill:none}", draw: (b) => box(b, 'class="v09"'), expect: (b) => ({ count: 1, color: "#FF00FF" }) },
  { id: "V10", title: "transform list with commas", draw: (b) => `<rect width="15" height="10" ${S.replace("0.3", "0.15")} transform="translate(${b.x + 5},${b.y + 5}),scale(2)"/>`, expect: (b) => ({ count: 1, bbox: boxBB(b) }) },
  { id: "V11", title: "compact path numbers", note: "Exponents and run-together numbers: \"M.5.5\" style.",
    draw: (b) => `<path d="M${b.x + 5}e0,${b.y + 5}h3e1v.2e2h-30z" ${S}/>`, expect: (b) => ({ count: 1, closed: true, bbox: boxBB(b) }) },
  { id: "V12", title: "fill-rule from CSS", note: "Same as G14 but nonzero set in CSS; SVG shows a solid square.", css: ".v12{fill:#000;fill-rule:nonzero}",
    draw: (b) => `<path class="v12" d="M${b.x + 5} ${b.y + 3}h30v24h-30z M${b.x + 13} ${b.y + 10}h14v10h-14z"/>`, expect: (b) => ({ bbox: [b.x + 5, b.y + 3, b.x + 35, b.y + 27] }) },
];

/* ---------- 07 image masks (clipped images) ---------- */

// LightBurn turns a clip on an <image> into an image mask (I10). These probes find out which clip
// structures it accepts. `masked: true` = every imported Bitmap must carry a mask.
const pic = (x, y, w, h, extra = "") =>
  `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="data:image/png;base64,${IMAGES.png}" ${extra}/>`;
const circ = (cx, cy, rr) => `<circle cx="${cx}" cy="${cy}" r="${rr}"/>`;
const masks = [
  { id: "M01", title: "MuPDF structure", note: "Exactly what MuPDF writes: clipPath (path with its own transform) on a <g>, image inside a transformed <g>. Faithful: circle r 10.",
    draw: (b) => `<clipPath id="m01"><path transform="matrix(1,0,0,-1,0,${2 * b.cy})" d="M${b.cx + 10} ${b.cy}A10 10 0 0 1 ${b.cx - 10} ${b.cy}A10 10 0 0 1 ${b.cx + 10} ${b.cy}Z"/></clipPath><g clip-path="url(#m01)"><g transform="matrix(0.5,0,0,0.5,${b.x + 5},${b.y + 5})"><image width="60" height="40" xlink:href="data:image/png;base64,${IMAGES.png}"/></g></g>`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 10, b.cy - 10, b.cx + 10, b.cy + 10] }) },
  { id: "M02", title: "rect clip on <image>", note: "Clip to the middle 20 x 10 mm.",
    draw: (b) => `<clipPath id="m02"><rect x="${b.cx - 10}" y="${b.cy - 5}" width="20" height="10"/></clipPath>${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m02)"')}`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 10, b.cy - 5, b.cx + 10, b.cy + 5] }) },
  { id: "M03", title: "circle clip on <g>", note: "Clip on a group around a plain image.",
    draw: (b) => `<clipPath id="m03">${circ(b.cx, b.cy, 10)}</clipPath><g clip-path="url(#m03)">${pic(b.x + 5, b.y + 5, 30, 20)}</g>`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 10, b.cy - 10, b.cx + 10, b.cy + 10] }) },
  { id: "M04", title: "objectBoundingBox units", note: "clipPathUnits=objectBoundingBox ellipse filling the image: 30 x 20 ellipse.",
    draw: (b) => `<clipPath id="m04" clipPathUnits="objectBoundingBox"><ellipse cx="0.5" cy="0.5" rx="0.5" ry="0.5"/></clipPath>${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m04)"')}`,
    expect: (b) => ({ masked: true, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "M05", title: "two shapes (union)", note: "Clip = two circles r 6, left and right. Faithful: both circles show.",
    draw: (b) => `<clipPath id="m05">${circ(b.cx - 8, b.cy, 6)}${circ(b.cx + 8, b.cy, 6)}</clipPath>${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m05)"')}`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 14, b.cy - 6, b.cx + 14, b.cy + 6] }) },
  { id: "M06", title: "ring with hole (evenodd)", note: "Clip = ring, outer r 10, inner r 5, clip-rule evenodd. Faithful: centre of the image is cut out.",
    draw: (b) => `<clipPath id="m06"><path clip-rule="evenodd" d="M${b.cx + 10} ${b.cy}A10 10 0 1 0 ${b.cx - 10} ${b.cy}A10 10 0 1 0 ${b.cx + 10} ${b.cy}Z M${b.cx + 5} ${b.cy}A5 5 0 1 0 ${b.cx - 5} ${b.cy}A5 5 0 1 0 ${b.cx + 5} ${b.cy}Z"/></clipPath>${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m06)"')}`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 10, b.cy - 10, b.cx + 10, b.cy + 10] }) },
  { id: "M07", title: "rotated image, clip on it", note: "Image rotated 30 degrees about the centre; circle clip on the image (rotates with it, so still a circle r 9).",
    draw: (b) => `<clipPath id="m07">${circ(b.cx, b.cy, 9)}</clipPath>${pic(b.x + 5, b.y + 5, 30, 20, `clip-path="url(#m07)" transform="rotate(30 ${b.cx} ${b.cy})"`)}`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 9, b.cy - 9, b.cx + 9, b.cy + 9] }) },
  { id: "M08", title: "clip on <g>, rotated image inside", note: "Square clip 18 x 18 on the group; image rotated 30 degrees inside. Faithful: an upright square.",
    draw: (b) => `<clipPath id="m08"><rect x="${b.cx - 9}" y="${b.cy - 9}" width="18" height="18"/></clipPath><g clip-path="url(#m08)">${pic(b.x + 5, b.y + 5, 30, 20, `transform="rotate(30 ${b.cx} ${b.cy})"`)}</g>`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 9, b.cy - 9, b.cx + 9, b.cy + 9] }) },
  { id: "M09", title: "nested clips", note: "Group clipped to the left half; image clipped to a circle r 10. Faithful: left half circle.",
    draw: (b) => `<clipPath id="m09a"><rect x="${b.x}" y="${b.y}" width="20" height="30"/></clipPath><clipPath id="m09b">${circ(b.cx, b.cy, 10)}</clipPath><g clip-path="url(#m09a)">${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m09b)"')}</g>`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 10, b.cy - 10, b.cx, b.cy + 10] }) },
  { id: "M10", title: "clip bigger than image", note: "Clip covers the whole image: no visible change.",
    draw: (b) => `<clipPath id="m10"><rect x="${b.x}" y="${b.y}" width="40" height="30"/></clipPath>${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m10)"')}`,
    expect: (b) => ({ count: 1, bbox: [b.x + 5, b.y + 5, b.x + 35, b.y + 25] }) },
  { id: "M11", title: "transformed clip shape", note: "Clip = 12 x 12 square rotated 45 degrees (diamond, half-diagonal 8.49).",
    draw: (b) => `<clipPath id="m11"><rect x="${b.cx - 6}" y="${b.cy - 6}" width="12" height="12" transform="rotate(45 ${b.cx} ${b.cy})"/></clipPath>${pic(b.x + 5, b.y + 5, 30, 20, 'clip-path="url(#m11)"')}`,
    expect: (b) => { const e = 6 * Math.SQRT2; return { masked: true, bbox: [b.cx - e, b.cy - e, b.cx + e, b.cy + e] }; } },
  { id: "M12", title: "clip on <g> with image + vector", note: "One clip (circle r 10) over an image and a rectangle outline. Faithful: both cut to the circle. Vectors are known not to be clipped by LightBurn.",
    draw: (b) => `<clipPath id="m12">${circ(b.cx, b.cy, 10)}</clipPath><g clip-path="url(#m12)">${pic(b.x + 5, b.y + 5, 30, 20)}<rect x="${b.cx - 12}" y="${b.cy - 7}" width="24" height="14" ${S}/></g>`,
    expect: (b) => ({ masked: true, bbox: [b.cx - 10, b.cy - 10, b.cx + 10, b.cy + 10] }) },
];

export const FILES = [
  { name: "01-geometry", title: "Geometry, paths, transforms", probes: geometry },
  { name: "02-styles", title: "Styles, colours, visibility", probes: styles },
  { name: "03-effects", title: "Clipping, masks, dashes, gradients, filters", probes: effects },
  { name: "04-images", title: "Images", probes: images },
  { name: "05-text", title: "Text", probes: text },
  { name: "06-svg2-css", title: "SVG 2 and CSS", probes: svg2 },
  { name: "07-image-masks", title: "Clipped images (LightBurn image masks)", probes: masks },
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Shared document-level <style> for a file (CSS rules from its probes).
export function fileCss(file) {
  const rules = file.probes.filter((p) => p.css && !p.cdata).map((p) => p.css).join("\n");
  const cdata = file.probes.filter((p) => p.cdata).map((p) => p.css).join("\n");
  return (rules ? `<style>\n${rules}\n</style>\n` : "") + (cdata ? `<style><![CDATA[\n${cdata}\n]]></style>\n` : "");
}

export function buildSvg(file) {
  const parts = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${PAGE.w}mm" height="${PAGE.h}mm" viewBox="0 0 ${PAGE.w} ${PAGE.h}">`,
    `<!-- LightBurn import probe: ${file.title}. Generated by test/lightburn/make-probes.mjs -->`,
    fileCss(file),
    `<rect id="frame" x="0" y="0" width="${PAGE.w}" height="${PAGE.h}" fill="none" stroke="#000" stroke-width="0.3"/>`,
    `<rect id="marker" x="3" y="3" width="6" height="6" fill="#000"/>`,
    `<text x="12" y="8" font-family="Arial" font-size="4">${esc(file.name)}: ${esc(file.title)}</text>`,
  ];
  file.probes.forEach((p, i) => {
    const b = cell(i);
    parts.push(`<g id="probe-${p.id}">${p.draw(b)}</g>`);
    parts.push(`<text x="${b.lx}" y="${b.ly}" font-family="Arial" font-size="2.6">${p.id} ${esc(p.title)}</text>`);
  });
  parts.push("</svg>\n");
  return parts.join("\n");
}
