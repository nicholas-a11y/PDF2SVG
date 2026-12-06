// Convert the converter's final SVG into a LightBurn project file (.lbrn2).
//
// A native project keeps what an SVG import can't: text stays editable with its bold and italic,
// image clips become image masks, and page outlines go on a tool layer that isn't output.
// Format notes: units are mm with y pointing up; a shape's layer is its CutIndex (0-29 are the
// colour layers C00-C29, 30 and 31 the tool layers T1 and T2).
// Requires Paper.js as the global `paper` (for path data), like flatten.js. The paths' vertex lists
// are written in the geometry workers (geometry-worker.js), several at once.

import { runInWorkers, pauser } from "./flatten.js";

const PT_TO_MM = 25.4 / 72;
const MM_PER_PX = 25.4 / 96; // an image's native size: its pixels at 96 per inch
const T1 = 30, T2 = 31;

// The colour of each layer C00-C29, in index order.
export const PALETTE_HEX = ["000000", "0000ff", "ff0000", "00e000", "d0d000", "ff8000", "00e0e0", "ff00ff",
  "b4b4b4", "0000a0", "a00000", "00a000", "a0a000", "c08000", "00a0ff", "a000a0", "808080", "7d87b9",
  "bb7784", "4a6fe3", "d33f6a", "8cd78c", "f0b98d", "f6c4e1", "fa9ed4", "500a78", "b45a00", "004754",
  "86fa88", "ffdb66"];
const PALETTE = PALETTE_HEX.map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));

// Each distinct colour gets its own layer: the nearest colour layer that no earlier colour has taken
// (the way an SVG import assigns them, so both land on the same layers in the usual cases). Once all
// 30 are taken, colours share their nearest layer.
function layerPicker() {
  const byColour = new Map(), taken = new Set();
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  return (rgb) => {
    const key = rgb.join(",");
    if (byColour.has(key)) return byColour.get(key);
    let best = -1, bestFree = -1;
    PALETTE.forEach((p, i) => {
      if (best < 0 || dist(rgb, p) < dist(rgb, PALETTE[best])) best = i;
      if (!taken.has(i) && (bestFree < 0 || dist(rgb, p) < dist(rgb, PALETTE[bestFree]))) bestFree = i;
    });
    const layer = bestFree >= 0 ? bestFree : best;
    taken.add(layer);
    byColour.set(key, layer);
    return layer;
  };
}

// "rgb(1, 2, 3)" / "rgba(1, 2, 3, 0.5)" -> [1, 2, 3]; anything else (none, gradients) -> null
function parseColour(css) {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(css || "");
  if (!m) return null;
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
  return [m[1], m[2], m[3]].map((v) => Math.round(+v));
}

// ---------- numbers, matrices, XML ----------

const num = (n) => {
  const s = (Math.round(n * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  .replace(/\r?\n/g, "&#10;");
// matrices are [a, b, c, d, e, f] as in SVG: x' = a x + c y + e, y' = b x + d y + f
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const inv = ([a, b, c, d, e, f]) => {
  const k = a * d - b * c;
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k];
};
const ofDom = (m) => [m.a, m.b, m.c, m.d, m.e, m.f];
const xform = (m) => `<XForm>${m.map(num).join(" ")}</XForm>`;

// ---------- images ----------

// Pixel size of a PNG or JPEG, from its header.
function imageSize(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const v = new DataView(bytes.buffer, bytes.byteOffset);
    return { width: v.getUint32(16), height: v.getUint32(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let i = 2; i + 9 < bytes.length;) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1], len = (bytes[i + 2] << 8) | bytes[i + 3];
      // SOF0-SOF15, except DHT (C4), JPG (C8) and DAC (CC)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { width: (bytes[i + 7] << 8) | bytes[i + 8], height: (bytes[i + 5] << 8) | bytes[i + 6] };
      i += 2 + len;
    }
  }
  return null;
}

// ---------- the converter ----------

// Options:
//   orderLayers: give each layer a priority so that layers drawn later in the PDF are on top, as
//     LightBurn stacks overlapping shapes by layer priority (and outputs them in that order).
//   textLayer: put all text (editable, and drawn as shapes) on this layer instead of by colour.
//   vectorLayer: put all other lines and shapes on this layer instead of by colour (page outlines
//     stay on T2).
//   imageLayer: the layer for images.
// Async: the paths' vertex lists are written in workers. onProgress(done, total, stage) as in
// flatten.js bakeGeometry(), with stages "reading-lbrn2" and "lbrn2".
export async function svgToLbrn2(svgText, { orderLayers = false, textLayer = null, vectorLayer = null, imageLayer = 0, onProgress } = {}) {
  const P = window.paper;
  P.setup(new P.Size(1, 1)); // headless Paper project, used only to read path data

  // Attached to the document (off screen) so getCTM() and computed styles work.
  const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-100000px;top:0;width:0;height:0;overflow:hidden";
  const svg = document.adoptNode(parsed); // moved, not copied: a long PDF has tens of thousands of elements
  host.appendChild(svg);
  document.body.appendChild(host);

  try {
    // SVG user units (points, y down) -> mm, y up, with the page's top-left corner at (0, height).
    const heightMm = (svg.viewBox.baseVal?.height || svg.height.baseVal.value) * PT_TO_MM;
    const toMm = mul([PT_TO_MM, 0, 0, -PT_TO_MM, 0, heightMm], inv(ofDom(svg.getCTM())));
    const matrixOf = (el) => mul(toMm, ofDom(el.getCTM()));

    const pick = layerPicker();
    const vectorLayers = new Map(); // index -> { fill: all shapes filled, no stroke }
    const imageLayers = new Set();
    const useLayer = (i, filled) => {
      const l = vectorLayers.get(i);
      vectorLayers.set(i, { filled: (l ? l.filled : true) && filled });
    };
    const shapes = [];
    // What's drawn where, in paint order, for orderLayers: { key, box (screen) }. key is the Cuts/Layers
    // row ("v2" vector layer C02, "i0" images on C00). Every shape counts as hiding what's beneath it, as
    // the receiving project decides whether a layer is drawn filled (its Fill or Line mode).
    const painted = [];
    // k: the path's vertex task, when it only counts if the path turns out to draw something.
    const paint = (key, el, k = -1) => {
      if (!orderLayers) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) painted.push({ key, x0: r.left, x1: r.right, y0: r.top, y1: r.bottom, k });
    };
    // Paths whose vertex lists the workers write: { i, d, m }. Their shapes are placeholders in
    // `shapes` ({ k, layer }) until the answers are in.
    const pathTasks = [], pathLayers = [];
    const images = new Map(); // base64 -> SourceHash
    let nextId = 0;

    // A Path shape for Paper path data, transformed by m. Returns "" for nothing drawable.
    const pathShape = (d, m, layer, extra = "", pad = "    ") => {
      const item = new P.CompoundPath({ pathData: d, insert: false });
      item.transform(new P.Matrix(...m));
      let verts = "", prims = "", base = 0;
      for (const path of item.children) {
        const segs = path.segments;
        if (segs.length < 2) continue;
        const curves = segs.length - (path.closed ? 0 : 1);
        const bez = (i) => !segs[i].handleOut.isZero() || !segs[(i + 1) % segs.length].handleIn.isZero();
        segs.forEach((s, i) => {
          const p = s.point;
          verts += `V${num(p.x)} ${num(p.y)}`;
          const out = i < curves && bez(i), into = (path.closed || i > 0) && bez((i - 1 + segs.length) % segs.length);
          if (out) verts += `c0x${num(p.x + s.handleOut.x)}c0y${num(p.y + s.handleOut.y)}`;
          if (into) verts += `c1x${num(p.x + s.handleIn.x)}c1y${num(p.y + s.handleIn.y)}`;
        });
        for (let i = 0; i < curves; i++) prims += `${bez(i) ? "B" : "L"}${base + i} ${base + ((i + 1) % segs.length)}`;
        base += segs.length;
      }
      if (!prims) return "";
      return `${pad}<Shape Type="Path" CutIndex="${layer}"${extra}>\n${pad}    ${xform([1, 0, 0, 1, 0, 0])}\n`
        + `${pad}    <VertList>${verts}</VertList>\n${pad}    <PrimList>${prims}</PrimList>\n${pad}</Shape>\n`;
    };

    // Path data for the basic shapes (page outlines are <rect>s).
    const pathData = (el) => {
      const a = (n) => parseFloat(el.getAttribute(n)) || 0;
      switch (el.tagName) {
        case "path": return el.getAttribute("d") || "";
        case "rect": return `M${a("x")},${a("y")}h${a("width")}v${a("height")}h${-a("width")}z`;
        case "line": return `M${a("x1")},${a("y1")}L${a("x2")},${a("y2")}`;
        case "polyline": case "polygon": {
          const p = (el.getAttribute("points") || "").trim();
          return p ? `M${p}${el.tagName === "polygon" ? "z" : ""}` : "";
        }
        case "circle": case "ellipse": {
          const rx = el.tagName === "circle" ? a("r") : a("rx"), ry = el.tagName === "circle" ? a("r") : a("ry");
          const cx = a("cx"), cy = a("cy");
          return `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0z`;
        }
      }
      return "";
    };

    const skip = "defs, clipPath, mask, pattern, symbol, marker";
    const hidden = (style) => style.display === "none" || parseFloat(style.opacity) === 0;

    const all = [...svg.querySelectorAll("path, rect, line, polyline, polygon, circle, ellipse, image, text")];
    const pause = pauser(onProgress, "reading-lbrn2");
    for (const [n, el] of all.entries()) {
      await pause(n, all.length);
      if (el.closest(skip)) continue;
      const style = getComputedStyle(el);
      if (hidden(style)) continue;

      if (el.tagName === "image") {
        const href = el.getAttribute("href") || el.getAttributeNS("http://www.w3.org/1999/xlink", "href") || "";
        const m = /^data:image\/(?:png|jpeg);base64,([\s\S]*)$/.exec(href);
        if (!m) continue;
        const data = m[1].replace(/\s+/g, "");
        const px = imageSize(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
        if (!px) continue;
        const a = (n) => el[n].baseVal.value;
        const [x, y, w, h] = [a("x"), a("y"), a("width"), a("height")];
        // preserveAspectRatio: "none" stretches; otherwise the image is fitted and centred
        let sx = w / px.width, sy = h / px.height;
        if (el.getAttribute("preserveAspectRatio")?.trim() !== "none") sx = sy = Math.min(sx, sy);
        const k = 1 / MM_PER_PX;
        // The shape is centred on its origin, native size; its first row is at low y. In the SVG's
        // y-down frame that is the top, and toMm turns it upright.
        const m0 = matrixOf(el), xf = mul(m0, [sx * k, 0, 0, sy * k, x + w / 2, y + h / 2]);
        let hash = images.get(data), first = false;
        if (hash === undefined) { images.set(data, (hash = images.size)); first = true; }
        const layer = imageLayer;
        imageLayers.add(layer);
        paint("i" + layer, el);
        const bitmap = (pad, ids) => `${pad}<Shape Type="Bitmap" CutIndex="${layer}"${ids} W="${num(px.width * MM_PER_PX)}" H="${num(px.height * MM_PER_PX)}"`
          + ` Gamma="1" Contrast="0" Brightness="0" EnhanceAmount="0" EnhanceRadius="0" EnhanceDenoise="0" File="" SourceHash="${hash}"`
          + `${first ? ` Data="${data}"` : ""}>${xform(xf)}</Shape>\n`;
        // A clip on the image (one path, in the image's own coordinates) becomes its mask on T1.
        const clipId = /url\(\s*["']?#([^"')]+)/.exec(el.getAttribute("clip-path") || "")?.[1];
        const clip = clipId && svg.querySelector(`clipPath[id="${CSS.escape(clipId)}"]`);
        const clipPath = clip && clip.children.length === 1 && clip.firstElementChild.tagName === "path" ? clip.firstElementChild : null;
        let mask = "";
        if (clipPath) {
          const own = clipPath.transform.baseVal.consolidate();
          const maskId = nextId++, bitmapId = nextId++;
          mask = pathShape(clipPath.getAttribute("d") || "", own ? mul(m0, ofDom(own.matrix)) : m0, T1,
            ` ShapeID="${maskId}" UsedByID="${bitmapId}"`, "            ");
          if (mask) {
            useLayer(T1, false);
            shapes.push(`    <Shape Type="Group">\n        ${xform([1, 0, 0, 1, 0, 0])}\n        <Children>\n${mask}`
              + bitmap("            ", ` ShapeID="${bitmapId}" MaskID="${maskId}"`) + `        </Children>\n    </Shape>\n`);
          }
        }
        if (!mask) shapes.push(bitmap("    ", ""));
        continue;
      }

      if (el.tagName === "text") {
        for (const span of el.querySelectorAll("tspan")) {
          if (span.querySelector("tspan")) continue;
          const st = getComputedStyle(span);
          const colour = parseColour(st.fill) || parseColour(st.stroke);
          if (!colour || hidden(st)) continue;
          const layer = textLayer ?? pick(colour);
          useLayer(layer, true);
          paint("v" + layer, span);
          const xs = span.x.baseVal, ys = span.y.baseVal;
          const ox = xs.numberOfItems ? xs.getItem(0).value : 0, oy = ys.numberOfItems ? ys.getItem(0).value : 0;
          const size = parseFloat(st.fontSize) || 12;
          // One Text per x position the SVG gives. With "Reflow text" on there is one per line or
          // column, so each is one editable run; with it off there is one per letter, and each letter
          // keeps the place the PDF gives it (as LightBurn's own SVG import does).
          const chars = [...(span.textContent || "")];
          const runs = [{ x: ox, y: oy, s: "" }];
          chars.forEach((ch, i) => {
            if (i && i < xs.numberOfItems)
              runs.push({ x: xs.getItem(i).value, y: i < ys.numberOfItems ? ys.getItem(i).value : oy, s: "" });
            runs[runs.length - 1].s += ch;
          });
          const m = matrixOf(span);
          const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
          if (!scale) continue;
          // The family as the SVG names it. Not the computed style: a name CSS can't read unquoted
          // (a word starting with a digit, as in "Font Awesome 6 Free Solid") is dropped there, and
          // the page's own font (system-ui) would be written instead.
          const named = span.closest("[font-family]")?.getAttribute("font-family") ?? st.fontFamily;
          const family = (named.split(",")[0] || "Arial").trim().replace(/^["']|["']$/g, "") || "Arial";
          const bold = (parseInt(st.fontWeight, 10) || 400) >= 600;
          const italic = /italic|oblique/.test(st.fontStyle);
          const ah = { middle: 1, end: 2 }[st.textAnchor] ?? 0;
          for (const r of runs) {
            if (!r.s.trim()) continue;
            // the text's own frame is y down; mirror it so it reads upright in y-up mm
            const xf = mul(m, [1 / scale, 0, 0, -1 / scale, r.x, r.y]);
            shapes.push(`    <Shape Type="Text" CutIndex="${layer}" Font="${esc(family)},-1,4096,5,${bold ? 700 : 400},${italic ? 1 : 0},0,0,0,0"`
              + ` Str="${esc(r.s)}" H="${num(size * scale)}" LS="0" LnS="0" Ah="${ah}" Av="2" Weld="0"`
              + `${bold ? ' Bold="1"' : ""}${italic ? ' Italic="1"' : ""} HasBackupPath="0">${xform(xf)}</Shape>\n`);
          }
        }
        continue;
      }

      if (el.closest("text")) continue;
      const stroke = parseColour(style.stroke), fill = parseColour(style.fill);
      if (!stroke && !fill) continue;
      const outline = !!el.closest("#page-outlines");
      const glyph = el.classList.contains("glyph");
      const layer = outline ? T2 : glyph ? textLayer ?? pick(stroke || fill) : vectorLayer ?? pick(stroke || fill);
      const k = pathTasks.length;
      pathTasks.push({ i: k, d: pathData(el), m: matrixOf(el) });
      pathLayers.push({ layer, filled: !stroke && !outline });
      if (!outline) paint("v" + layer, el, k);
      shapes.push({ k, layer });
    }

    // The vertex lists, in the workers. One that fails there is written here instead.
    const lists = await runInWorkers("lbrn2", pathTasks, () => ({}), onProgress, 500);
    const shapeOf = (k) => {
      const r = lists.get(k);
      if (r.failed) return pathShape(pathTasks[k].d, pathTasks[k].m, pathLayers[k].layer);
      return r.prims ? `    <Shape Type="Path" CutIndex="${pathLayers[k].layer}">\n        ${xform([1, 0, 0, 1, 0, 0])}\n`
        + `        <VertList>${r.verts}</VertList>\n        <PrimList>${r.prims}</PrimList>\n    </Shape>\n` : "";
    };
    for (let k = 0; k < shapes.length; k++) {
      if (typeof shapes[k] === "string") continue;
      const { k: t } = shapes[k];
      shapes[k] = shapeOf(t);
      if (shapes[k]) useLayer(pathLayers[t].layer, pathLayers[t].filled);
    }
    const drew = (t) => { const r = lists.get(t); return r.failed ? !!pathShape(pathTasks[t].d, pathTasks[t].m, 0) : !!r.prims; };
    for (let k = painted.length - 1; k >= 0; k--) if (painted[k].k >= 0 && !drew(painted[k].k)) painted.splice(k, 1);

    const priority = orderLayers ? layerPriorities(painted, [...vectorLayers.keys()], [...imageLayers]) : null;
    const name = (i) => (i === T1 ? "T1" : i === T2 ? "T2" : `C${String(i).padStart(2, "0")}`);
    const setting = (tag, type, i) => `    <${tag} type="${type}">\n        <index Value="${i}"/>\n        <name Value="${name(i)}"/>\n`
      + (priority ? `        <priority Value="${priority.get((tag === "CutSetting" ? "v" : "i") + i)}"/>\n` : "") + `    </${tag}>\n`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<LightBurnProject AppVersion="2.2.02" FormatVersion="1">\n`
      + [...vectorLayers].sort((a, b) => a[0] - b[0])
        .map(([i, l]) => setting("CutSetting", i >= T1 ? "Tool" : l.filled ? "Scan" : "Cut", i)).join("")
      + [...imageLayers].sort((a, b) => a - b).map((i) => setting("CutSetting_Img", "Image", i)).join("")
      + shapes.join("")
      + `</LightBurnProject>\n`;
  } finally {
    host.remove();
    P.project.remove();
  }
}

// Layer priorities that stack the layers the way the PDF paints them: where a shape overlaps one
// on another row that was painted earlier and hides what's beneath it (a fill or an image), the
// later row should be on top, i.e. have the higher priority. Overlaps are weighed by area; when rows
// are both above and below each other, the heavier side wins (a priority is per layer, not per
// shape). Rows with nothing to decide keep LightBurn's usual order: vector layers by number, then
// images, with the tool layers T1 and T2 last.
function layerPriorities(painted, vectorKeys, imageKeys) {
  const tool = (i) => i >= 30;
  const rows = [...vectorKeys.filter((i) => !tool(i)).sort((a, b) => a - b).map((i) => "v" + i),
    ...imageKeys.sort((a, b) => a - b).map((i) => "i" + i)];
  const rank = new Map(rows.map((k, i) => [k, i]));
  // weight["a>b"]: area where a is painted over b
  const weight = new Map();
  // A sweep along the drawing's longer side, which finds the overlapping pairs with the fewest
  // comparisons (pages are stacked one below the other, so along x every page overlaps every other).
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of painted) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); y0 = Math.min(y0, p.y0); y1 = Math.max(y1, p.y1); }
  const alongY = y1 - y0 > x1 - x0;
  const lo = alongY ? "y0" : "x0", hi = alongY ? "y1" : "x1", lo2 = alongY ? "x0" : "y0", hi2 = alongY ? "x1" : "y1";
  const order = painted.map((_, i) => i).sort((a, b) => painted[a][lo] - painted[b][lo]);
  for (let n = 0; n < order.length; n++) {
    const A = painted[order[n]];
    for (let m = n + 1; m < order.length && painted[order[m]][lo] < A[hi]; m++) {
      const B = painted[order[m]];
      if (A.key === B.key) continue;
      const dx = Math.min(A[hi], B[hi]) - B[lo], dy = Math.min(A[hi2], B[hi2]) - Math.max(A[lo2], B[lo2]);
      if (!(dx > 0 && dy > 0)) continue;
      const w = dx * dy;
      const [lower, upper] = order[n] < order[m] ? [A, B] : [B, A];
      const k = upper.key + ">" + lower.key;
      weight.set(k, (weight.get(k) || 0) + w);
    }
  }
  // Keep the heavier direction of each pair; add the edges heaviest first, skipping any that would
  // make a cycle. Then sort topologically, taking the usual order where there's a choice.
  const below = new Map(rows.map((k) => [k, new Set()])); // below.get(a): rows that must be under a
  const reaches = (from, to, seen = new Set()) => from === to
    || [...below.get(from)].some((n) => !seen.has(n) && (seen.add(n), reaches(n, to, seen)));
  const edges = [...weight].map(([k, w]) => { const [a, b] = k.split(">"); return { a, b, w: w - (weight.get(b + ">" + a) || 0) }; })
    .filter((e) => e.w > 0 && below.has(e.a) && below.has(e.b)).sort((x, y) => y.w - x.w);
  for (const { a, b } of edges) if (!reaches(b, a)) below.get(a).add(b);
  const out = [], done = new Set();
  while (out.length < rows.length) {
    const next = rows.filter((k) => !done.has(k) && [...below.get(k)].every((b) => done.has(b)))
      .sort((x, y) => rank.get(x) - rank.get(y))[0];
    out.push(next); done.add(next);
  }
  const priority = new Map(out.map((k, i) => [k, i]));
  for (const i of vectorKeys.filter(tool).sort((a, b) => a - b)) priority.set("v" + i, priority.size);
  return priority;
}
