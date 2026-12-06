// Keep text as text, except where text can't be written faithfully as SVG text.
//
// MuPDF's SVG writer writes either all text as text or all of it as outlines. This sits between a
// page and the writer's device: it passes every drawing call through unchanged, except
//  - text in the chosen font families (fonts that aren't installed), drawn as shapes;
//  - text in Type 3 fonts, whose letters are drawings stored in the PDF (there is no font to install;
//    MuPDF names them "Type3 (12 0 R)"): always drawn as shapes;
//  - text drawn as an outline (PDF text render modes 1 and 2): the writer would turn the outline
//    into solid text, so it is drawn as an outlined shape. For "fill and outline" text the fill is
//    drawn as a shape too, so both parts stay together;
//  - invisible text (render mode 3, as on scanned pages made searchable): dropped. The writer keeps
//    it as fully transparent text, and software that ignores opacity would show it.
// Shapes go in the same place in the drawing order, so only that text loses editability.

export const OUTLINED_TEXT_LAYER = "pdf2svg-outlined-text";

// SVG path data (as MuPDF writes glyphs) -> list of absolute [cmd, ...points], cubic only.
function parsePathData(d) {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const out = []; let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0;
  const n = () => +tok[i++];
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "M") { x = ox + n(); y = oy + n(); sx = x; sy = y; out.push(["M", x, y]); cmd = rel ? "l" : "L"; }
    else if (C === "L") { x = ox + n(); y = oy + n(); out.push(["L", x, y]); }
    else if (C === "H") { x = ox + n(); out.push(["L", x, y]); }
    else if (C === "V") { y = oy + n(); out.push(["L", x, y]); }
    else if (C === "C") { const a = [ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n()]; x = a[4]; y = a[5]; out.push(["C", ...a]); }
    else if (C === "Q") { const qx = ox + n(), qy = oy + n(), ex = ox + n(), ey = oy + n();
      out.push(["C", x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey), ex, ey]); x = ex; y = ey; }
    else if (C === "Z") { out.push(["Z"]); x = sx; y = sy; }
    else throw new Error("unsupported path command " + cmd);
  }
  return out;
}

// The calls a device can receive (see the device below), except the image and shading calls: a
// device without those handlers is never given an Image or Shade (see unowned above).
const CALLS = ["fillPath", "strokePath", "clipPath", "clipStrokePath", "fillText", "strokeText", "clipText",
  "clipStrokeText", "ignoreText", "popClip",
  "beginMask", "endMask", "beginGroup", "endGroup", "beginTile", "endTile", "beginLayer", "endLayer"];

// mupdf.js (1.28.6) gives some callbacks an object that wraps MuPDF data without holding a reference
// to it, but frees the data when the object is garbage-collected: the Font in Text.walk callbacks,
// and the Image or Shade a device gets in fillImage, fillImageMask, clipImageMask and fillShade. The
// data is then freed while the document still uses it, which corrupts MuPDF's memory; later calls
// fail with "memory access out of bounds". Taking the object off the collector's list leaves the
// data to MuPDF, which owns it. Every such callback must do this for every object it is given.
const unowned = (mupdf, obj) => { obj.constructor._finalizer?.unregister(obj); return obj; };

// Identifies a text drawing: its glyphs, their places and the matrix.
const textKey = (mupdf, text, ctm) => {
  let k = ctm.join(",");
  text.walk({
    beginSpan(font) { unowned(mupdf, font); },
    showGlyph(font, trm, glyph) { unowned(mupdf, font); k += `|${glyph}@${trm.join(",")}`; },
  });
  return k;
};

// A device that numbers every fillText call, for running pages with before the real run. Returns
// the numbers of the fillText calls followed directly by a strokeText of the same text: PDF
// "fill and outline" text. Number the calls the same way in outlinedDevice.
export function findFilledOutlinedText(mupdf) {
  const found = new Set();
  let fills = 0, last = null; // last: the previous call, if it was a fillText
  const handlers = Object.fromEntries(CALLS.map((name) => [name, () => { last = null; }]));
  handlers.fillText = (text, ctm) => { last = { n: fills++, key: textKey(mupdf, text, ctm) }; };
  handlers.strokeText = (text, stroke, ctm) => { if (last && last.key === textKey(mupdf, text, ctm)) found.add(last.n); last = null; };
  return { device: new mupdf.Device(handlers), found };
}

// A device that forwards everything to dev, but draws text as outlines when its font family (as the
// SVG writer names it) is in families, when it is drawn as an outline, and for fillText calls whose
// number is in filledOutlined (see findFilledOutlinedText); and drops invisible text.
// rect is the page rectangle of the writer.
export function outlinedDevice(mupdf, dev, families, rect, filledOutlined = new Set()) {
  let fills = 0;
  const familyCache = new Map();
  // The family name MuPDF's SVG writer gives a font: write one span as text and read it back.
  const familyOf = (span) => {
    const key = span.font.pointer;
    if (!familyCache.has(key)) {
      const buf = new mupdf.Buffer(), w = new mupdf.DocumentWriter(buf, "svg", "text=text");
      const d = w.beginPage(rect);
      d.fillText(span.text, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceGray, [0], 1);
      w.endPage(); w.close();
      familyCache.set(key, /font-family="([^"]*)"/.exec(buf.asString())?.[1] ?? "");
      d.destroy?.(); w.destroy?.(); buf.destroy?.();
    }
    return familyCache.get(key);
  };
  // A span's glyph outlines, in its text space (so ctm and stroke widths still apply).
  const outlineOf = (span, ctm) => {
    const buf = new mupdf.Buffer(), w = new mupdf.DocumentWriter(buf, "svg", "text=path");
    const d = w.beginPage(rect);
    d.fillText(span.text, ctm, mupdf.ColorSpace.DeviceGray, [0], 1);
    w.endPage(); w.close();
    const svg = buf.asString();
    d.destroy?.(); w.destroy?.(); buf.destroy?.();
    const glyphs = new Map([...svg.matchAll(/<path id="([^"]+)"\s+d="([^"]*)"/g)].map((m) => [m[1], parsePathData(m[2])]));
    const [a, b, c, dd, e, f] = mupdf.Matrix.invert(ctm);
    const path = new mupdf.Path();
    for (const m of svg.matchAll(/<use[^>]*?href="#([^"]+)"[^>]*?transform="matrix\(([^)]*)\)"/g)) {
      const g = glyphs.get(m[1]); if (!g) continue;
      const [ga, gb, gc, gd, ge, gf] = m[2].split(/[\s,]+/).map(Number);
      // glyph units -> device (use transform) -> text space (inverse ctm)
      const pt = (x, y) => { const X = ga * x + gc * y + ge, Y = gb * x + gd * y + gf; return [a * X + c * Y + e, b * X + dd * Y + f]; };
      // A glyph's contours are always closed, but MuPDF writes a Z only after the last one. Close
      // each, or text drawn as an outline gets line ends, with a notch where each contour starts.
      let open = false;
      for (const [cmd, ...p] of g) {
        if (cmd === "M") { if (open) path.closePath(); path.moveTo(...pt(p[0], p[1])); open = true; }
        else if (cmd === "L") path.lineTo(...pt(p[0], p[1]));
        else if (cmd === "C") path.curveTo(...pt(p[0], p[1]), ...pt(p[2], p[3]), ...pt(p[4], p[5]));
        else { path.closePath(); open = false; }
      }
      if (open) path.closePath();
    }
    return path;
  };
  // Split a text object into one Text per span, so each font is handled on its own.
  const spans = (text) => {
    const out = []; let cur = null;
    text.walk({
      beginSpan(font, trm, wmode) { cur = { font: unowned(mupdf, font), wmode, text: new mupdf.Text() }; out.push(cur); },
      showGlyph(font, trm, glyph, unicode, wmode) { cur.text.showGlyph(unowned(mupdf, font), trm, glyph, unicode, wmode); },
      endSpan() { cur = null; },
    });
    return out;
  };
  const shapes = (s) => { const f = familyOf(s); return families.has(f) || f.startsWith("Type3 ("); };
  const route = (text, ctm, asText, asPath, all = false) => {
    const parts = spans(text);
    if (!all && !parts.some(shapes)) { parts.forEach((s) => s.text.destroy?.()); return asText(text); }
    for (const s of parts) {
      if (all || shapes(s)) {
        // Marked as a layer, so the outlines can be told apart from other shapes later (see
        // OUTLINED_TEXT_LAYER in index.html, which turns the mark into class="glyph").
        const p = outlineOf(s, ctm);
        dev.beginLayer(OUTLINED_TEXT_LAYER); asPath(p); dev.endLayer();
        p.destroy?.();
      }
      else asText(s.text);
      s.text.destroy?.();
    }
  };
  return new mupdf.Device({
    fillPath: (...a) => dev.fillPath(...a),
    strokePath: (...a) => dev.strokePath(...a),
    clipPath: (...a) => dev.clipPath(...a),
    clipStrokePath: (...a) => dev.clipStrokePath(...a),
    fillText: (text, ctm, cs, color, alpha) => route(text, ctm, (t) => dev.fillText(t, ctm, cs, color, alpha),
      (p) => dev.fillPath(p, false, ctm, cs, color, alpha), filledOutlined.has(fills++)),
    strokeText: (text, stroke, ctm, cs, color, alpha) => route(text, ctm, null, (p) => dev.strokePath(p, stroke, ctm, cs, color, alpha), true),
    clipText: (...a) => dev.clipText(...a),
    clipStrokeText: (...a) => dev.clipStrokeText(...a),
    ignoreText: () => {}, // invisible text: dropped (see the top of this file)
    fillShade: (shade, ...a) => dev.fillShade(unowned(mupdf, shade), ...a),
    fillImage: (image, ...a) => dev.fillImage(unowned(mupdf, image), ...a),
    fillImageMask: (image, ...a) => dev.fillImageMask(unowned(mupdf, image), ...a),
    clipImageMask: (image, ...a) => dev.clipImageMask(unowned(mupdf, image), ...a),
    popClip: () => dev.popClip(),
    // An alpha soft mask comes with no colour space and an empty colour, which MuPDF.js won't pass
    // back to a device; with no colour space the colour isn't used, so give it one value.
    beginMask: (area, luminosity, cs, color) => dev.beginMask(area, luminosity, cs, color.length ? color : [0]),
    endMask: () => dev.endMask(),
    beginGroup: (...a) => dev.beginGroup(...a),
    endGroup: () => dev.endGroup(),
    beginTile: (...a) => dev.beginTile(...a),
    endTile: () => dev.endTile(),
    beginLayer: (...a) => dev.beginLayer(...a),
    endLayer: () => dev.endLayer(),
  });
}
