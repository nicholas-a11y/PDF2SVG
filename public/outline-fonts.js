// Draw text in chosen font families as outlines, and all other text as text.
//
// MuPDF's SVG writer writes either all text as text or all of it as outlines. This sits between a
// page and the writer's device: it passes every drawing call through unchanged, except text in the
// chosen families, which it passes on as filled (or stroked) shapes, in the same place in the
// drawing order. Used for fonts that aren't installed, so only that text loses editability.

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

// A device that forwards everything to dev, but draws text whose font family (as the SVG writer
// names it) is in families as outlines. rect is the page rectangle of the writer.
export function outlinedDevice(mupdf, dev, families, rect) {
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
      for (const [cmd, ...p] of g) {
        if (cmd === "M") path.moveTo(...pt(p[0], p[1]));
        else if (cmd === "L") path.lineTo(...pt(p[0], p[1]));
        else if (cmd === "C") path.curveTo(...pt(p[0], p[1]), ...pt(p[2], p[3]), ...pt(p[4], p[5]));
        else path.closePath();
      }
    }
    return path;
  };
  // Split a text object into one Text per span, so each font is handled on its own.
  const spans = (text) => {
    const out = []; let cur = null;
    text.walk({
      beginSpan(font, trm, wmode) { cur = { font, wmode, text: new mupdf.Text() }; out.push(cur); },
      showGlyph(font, trm, glyph, unicode, wmode) { cur.text.showGlyph(font, trm, glyph, unicode, wmode); },
      endSpan() { cur = null; },
    });
    return out;
  };
  const route = (text, ctm, asText, asPath) => {
    const parts = spans(text);
    if (!parts.some((s) => families.has(familyOf(s)))) return asText(text);
    for (const s of parts) {
      if (families.has(familyOf(s))) {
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
    fillText: (text, ctm, cs, color, alpha) => route(text, ctm, (t) => dev.fillText(t, ctm, cs, color, alpha), (p) => dev.fillPath(p, false, ctm, cs, color, alpha)),
    strokeText: (text, stroke, ctm, cs, color, alpha) => route(text, ctm, (t) => dev.strokeText(t, stroke, ctm, cs, color, alpha), (p) => dev.strokePath(p, stroke, ctm, cs, color, alpha)),
    clipText: (...a) => dev.clipText(...a),
    clipStrokeText: (...a) => dev.clipStrokeText(...a),
    ignoreText: (...a) => dev.ignoreText(...a),
    fillShade: (...a) => dev.fillShade(...a),
    fillImage: (...a) => dev.fillImage(...a),
    fillImageMask: (...a) => dev.fillImageMask(...a),
    clipImageMask: (...a) => dev.clipImageMask(...a),
    popClip: () => dev.popClip(),
    beginMask: (...a) => dev.beginMask(...a),
    endMask: () => dev.endMask(),
    beginGroup: (...a) => dev.beginGroup(...a),
    endGroup: () => dev.endGroup(),
    beginTile: (...a) => dev.beginTile(...a),
    endTile: () => dev.endTile(),
    beginLayer: (...a) => dev.beginLayer(...a),
    endLayer: () => dev.endLayer(),
  });
}
