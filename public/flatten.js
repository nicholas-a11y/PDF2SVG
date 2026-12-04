// Bake clipping and dashes into real geometry.
//
// Laser software often doesn't apply SVG clip-path or stroke-dasharray (clipped drawings come in in
// full and dashed lines come in solid). This rewrites the SVG so the shapes
// themselves are what the PDF shows: paths are cut against their clip regions (curves stay curves)
// and dashed strokes become separate dash segments. Clipped images keep one clip directly on the
// <image>, which laser software can use as an image mask. Requires Paper.js as the global `paper`.

const EPS = 1e-6;

// Options beyond clip and dashes:
//   outlineStrokes: lines at least this wide (in mm on the page) become filled shapes of their
//     outline; 0 = off. Uses paperjs-offset (global paperjsOffset).
//   knockout: cut what's painted on top out of the filled shapes and images below it (see knockOut).
//   imageMasks: give every clipped image one clip of its own (its mask), even with clip off, which
//     otherwise leaves clips where MuPDF puts them. A mask hides part of a photo without changing it.
//   wantEdits: return { svg, edits } instead of the SVG, edits being what knockout changed (see
//     applyEdits, which carries them over to the same drawing with editable text).
//   onProgress(done, total, stage): how far it has got; stage is "paths" (clips, dashes, thick
//     lines), "reading" (knockout reading the drawing) or "knockout" (shapes being cut).
// Async: knockout runs in workers. edits.failed counts shapes knockout had to leave whole.
export async function bakeGeometry(svgText, { clip = true, dashes = true, outlineStrokes = 0, knockout = false, imageMasks = false, wantEdits = false, onProgress } = {}) {
  if (!clip && !dashes && !outlineStrokes && !knockout && !imageMasks) return wantEdits ? { svg: svgText, edits: new Map() } : svgText;
  const P = window.paper;
  P.setup(new P.Size(1, 1)); // headless Paper project, used only for geometry

  // The SVG must be in the live document for getCTM() and computed styles to work.
  const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-100000px;top:0;width:0;height:0;overflow:hidden;visibility:hidden";
  const svg = document.importNode(parsed, true);
  host.appendChild(svg);
  document.body.appendChild(host);

  try {
    const regionCache = new Map();
    const toPaper = (m) => new P.Matrix(m.a, m.b, m.c, m.d, m.e, m.f);
    const skip = "clipPath, defs, mask, pattern, symbol, marker";

    // Clip region (in screen space) for an element carrying clip-path="url(#id)".
    const regionFor = (el) => {
      if (regionCache.has(el)) return regionCache.get(el);
      let region = null;
      const id = /url\(\s*["']?#([^"')]+)/.exec(el.getAttribute("clip-path") || "")?.[1];
      const cp = id && svg.querySelector(`clipPath[id="${CSS.escape(id)}"]`);
      if (cp) {
        const base = toPaper(el.getCTM());
        for (const child of cp.children) {
          if (child.tagName !== "path") { region = null; break; } // unsupported clip content: leave as is
          const item = new P.CompoundPath({ pathData: child.getAttribute("d") || "", insert: false });
          item.fillRule = (child.getAttribute("clip-rule") || cp.getAttribute("clip-rule")) === "evenodd" ? "evenodd" : "nonzero";
          const own = child.transform.baseVal.consolidate();
          item.transform(own ? base.appended(toPaper(own.matrix)) : base);
          region = region ? region.unite(item, { insert: false }) : item;
        }
      }
      regionCache.set(el, region);
      return region;
    };

    const isRect = (r) => {
      const b = r.bounds;
      return Math.abs(Math.abs(r.area) - b.width * b.height) <= 1e-6 * b.width * b.height;
    };

    const clipRegions = (el) => {
      const out = [];
      for (let n = el; n && n !== svg.parentNode; n = n.parentNode) {
        if (n.nodeType === 1 && n.hasAttribute("clip-path")) {
          const r = regionFor(n);
          if (r) out.push(r);
        }
      }
      return out;
    };

    const paths = [...svg.querySelectorAll("path")], pause = pauser(onProgress, "paths");
    for (const [n, el] of paths.entries()) {
      await pause(n, paths.length);
      if (el.closest(skip)) continue;
      const style = getComputedStyle(el);
      const filled = style.fill !== "none";
      const dashArr = style.strokeDasharray && style.strokeDasharray !== "none"
        ? style.strokeDasharray.split(/[\s,]+/).map(parseFloat).filter((v) => v >= 0) : null;

      let item = new P.CompoundPath({ pathData: el.getAttribute("d") || "", insert: false });
      item.fillRule = style.fillRule === "evenodd" ? "evenodd" : "nonzero";
      let changed = false;

      if (dashes && dashArr && dashArr.length && !filled && dashArr.some((v) => v > 0)) {
        item = dashify(P, item, dashArr, parseFloat(style.strokeDashoffset) || 0);
        el.removeAttribute("stroke-dasharray");
        el.removeAttribute("stroke-dashoffset");
        el.style.removeProperty("stroke-dasharray");
        changed = true;
      }

      if (clip) {
        const regions = clipRegions(el);
        if (regions.length) {
          const ctm = toPaper(el.getCTM());
          item.transform(ctm);
          let gone = false;
          for (const r of regions) {
            if (!item.bounds.intersects(r.bounds)) { gone = true; break; }
            if (isRect(r) && r.bounds.expand(0.02).contains(item.bounds)) continue;
            item = filled ? item.intersect(r, { insert: false }) : clipOpen(P, item, r);
            changed = true;
            if (isEmpty(item)) { gone = true; break; }
          }
          if (gone) { el.remove(); continue; }
          item.transform(ctm.inverted());
        }
      }

      if (changed) {
        if (isEmpty(item)) { el.remove(); continue; }
        el.setAttribute("d", item.pathData);
      }

      if (outlineStrokes && style.stroke !== "none") outlineStroke(P, svg, el, style, item, outlineStrokes);
    }

    if (clip || imageMasks) {
      // Images can't be cut like paths. Instead, all clips that apply to an image (its own and its
      // ancestors') are combined into one region, trimmed to the image, and attached to the <image>
      // itself as a single-path clipPath in the image's own coordinates. Laser software is more likely
      // to honour a clip there (as an image mask) than on a parent <g>, which is where MuPDF
      // puts them. Images entirely outside their clip (e.g. off the page) are removed. Without clip,
      // the other clips stay as they are and nothing is removed: only the images get their own.
      const imageClips = [];
      for (const img of [...svg.querySelectorAll("image")]) {
        if (img.closest(skip)) continue;
        const regions = clipRegions(img);
        if (!regions.length) continue;
        const ctm = toPaper(img.getCTM());
        if (!ctm.isInvertible()) continue;
        const bb = img.getBBox();
        const box = new P.Path.Rectangle({ point: [bb.x, bb.y], size: [bb.width, bb.height], insert: false });
        box.transform(ctm);
        let area = box, cut = false;
        for (const r of regions) {
          if (!area.bounds.intersects(r.bounds)) { area = null; break; }
          if (isRect(r) && r.bounds.expand(0.02).contains(area.bounds)) continue;
          area = area.intersect(r, { insert: false });
          cut = true;
          if (isEmpty(area)) { area = null; break; }
        }
        if (!area) { if (clip) img.remove(); continue; }
        if (cut) imageClips.push({ img, d: area.transform(ctm.inverted()).pathData });
      }
      if (clip) {
        for (const n of [...svg.querySelectorAll("[clip-path]")]) n.removeAttribute("clip-path");
        for (const cp of [...svg.querySelectorAll("clipPath")]) cp.remove();
      }
      if (imageClips.length) {
        const NS = "http://www.w3.org/2000/svg";
        let defs = svg.querySelector(":scope > defs");
        if (!defs) svg.insertBefore(defs = document.createElementNS(NS, "defs"), svg.firstChild);
        let n = 0;
        for (const { img, d } of imageClips) {
          const cp = document.createElementNS(NS, "clipPath");
          do cp.id = `image_clip_${++n}`; while (svg.querySelector(`[id="${cp.id}"]`));
          const p = cp.appendChild(document.createElementNS(NS, "path"));
          p.setAttribute("clip-rule", "evenodd");
          p.setAttribute("d", d);
          defs.appendChild(cp);
          img.setAttribute("clip-path", `url(#${cp.id})`);
        }
      }
      for (const d of [...svg.querySelectorAll("defs")]) if (!d.children.length) d.remove();
    }

    const edits = knockout ? await knockOut(P, svg, toPaper, skip, onProgress) : new Map();
    const out = new XMLSerializer().serializeToString(svg);
    return wantEdits ? { svg: out, edits } : out;
  } finally {
    host.remove();
    P.project.remove();
  }
}

const PT_TO_MM = 25.4 / 72;
const NS = "http://www.w3.org/2000/svg";

// The elements knockout edits are numbered by: shapes and images, in drawing order, not counting
// glyphs. The same drawing with text kept as text numbers them the same way.
const DRAWABLES = "path:not(.glyph), image";
const drawables = (svg, skip) => [...svg.querySelectorAll(DRAWABLES)].filter((el) => !el.closest(skip));

// A clip on an image, as one path in the image's own coordinates (replacing any clip of its own).
function setImageClip(svg, img, d) {
  const id = /url\(\s*["']?#([^"')]+)/.exec(img.getAttribute("clip-path") || "")?.[1];
  let cp = id && svg.querySelector(`clipPath[id="${CSS.escape(id)}"]`);
  if (!cp || cp.children.length !== 1 || cp.firstElementChild.tagName !== "path") {
    let defs = svg.querySelector(":scope > defs");
    if (!defs) svg.insertBefore(defs = document.createElementNS(NS, "defs"), svg.firstChild);
    let n = 1;
    while (svg.querySelector(`[id="knockout_clip_${n}"]`)) n++;
    cp = defs.appendChild(document.createElementNS(NS, "clipPath"));
    cp.id = `knockout_clip_${n}`;
    cp.appendChild(document.createElementNS(NS, "path")).setAttribute("clip-rule", "evenodd");
    img.setAttribute("clip-path", `url(#${cp.id})`);
  }
  cp.firstElementChild.setAttribute("d", d);
}

// A stroked path becomes the filled outline of its stroke, when the line is at least minMm wide on
// the page (thinner lines are usually cut lines, and stay lines). A path that is also filled keeps
// its fill and gets the outline as a new path just above it. item: the path's geometry, in its own
// coordinates.
function outlineStroke(P, svg, el, style, item, minMm) {
  const width = parseFloat(style.strokeWidth) || 0;
  const m = svg.getCTM().inverse().multiply(el.getCTM()); // own coordinates -> viewBox (points)
  const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  if (!(width * scale * PT_TO_MM >= minMm) || isEmpty(item)) return;
  const cap = style.strokeLinecap === "round" ? "round" : "butt";
  const join = { round: "round", bevel: "bevel" }[style.strokeLinejoin] || "miter";
  // paperjs-offset has no square caps: extend each open end by half the width, then cut it square.
  let src = item;
  if (style.strokeLinecap === "square") {
    src = item.clone({ insert: false });
    for (const p of src.children || [src]) {
      if (p.closed || p.segments.length < 2) continue;
      const a = p.getTangentAt(0), b = p.getTangentAt(p.length);
      if (a) p.insert(0, p.firstSegment.point.subtract(a.normalize(width / 2)));
      if (b) p.add(p.lastSegment.point.add(b.normalize(width / 2)));
    }
  }
  // Each subpath (each dash) is outlined on its own and checked: paperjs-offset sometimes returns
  // nonsense for short pieces of a curve (an 8 pt dash outlined 36 pt long). A result that leaves the
  // line's reach or has far from length x width of area is redone on the piece flattened into short
  // straight segments (within 5% of the width), which it outlines reliably.
  const limit = parseFloat(style.strokeMiterlimit) || 4, opts = { join, cap, limit, insert: false };
  const offset = (p) => { try { return window.paperjsOffset.offsetStroke(p, width / 2, opts); } catch { return null; } };
  const plausible = (o, p) => {
    if (!o || isEmpty(o)) return false;
    const expect = p.length * width, a = Math.abs(area(o));
    return p.bounds.expand(width * (Math.max(limit, 1) + 1)).contains(o.bounds)
      && a <= expect * 1.5 + 4 * width * width * limit && a >= expect * 0.25;
  };
  let outline = null;
  for (const piece of src.children ? [...src.children] : [src]) {
    if (piece.length < EPS) continue;
    let o = offset(piece);
    if (!plausible(o, piece)) {
      const flat = piece.clone({ insert: false });
      flat.flatten(Math.max(width * 0.05, EPS));
      o = offset(flat);
      if (!plausible(o, flat)) { console.warn("couldn't outline a line, kept as a line"); return; }
    }
    outline = outline ? outline.unite(o, { insert: false }) : o;
  }
  if (!outline || isEmpty(outline)) return;
  const target = style.fill !== "none" ? el.parentNode.insertBefore(el.cloneNode(false), el.nextSibling) : el;
  if (target !== el) el.setAttribute("stroke", "none");
  target.setAttribute("d", outline.pathData);
  target.setAttribute("fill", style.stroke);
  target.setAttribute("fill-rule", "nonzero");
  if (style.strokeOpacity !== "1") target.setAttribute("fill-opacity", style.strokeOpacity);
  else target.removeAttribute("fill-opacity");
  target.setAttribute("stroke", "none");
  for (const a of ["stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-opacity", "stroke-dasharray", "stroke-dashoffset"])
    target.removeAttribute(a);
}

// Knockout: what is painted on top is cut out of the filled shapes (fill only, no outline, text drawn
// as shapes included) and the images below it, so engraving the result matches what the PDF shows. On top means painted later
// and filled: shapes, text drawn as shapes, images. Lines (strokes) don't cut, as their width isn't
// kept. Returns the edits by drawable number: { d } new geometry, { clip } an image's new clip
// (both in the element's own coordinates), or { remove: true }; edits.failed counts the shapes
// left whole because cutting them failed or took longer than KNOCKOUT_TASK_MS.
// The cutting itself runs in workers (knockout-worker.js), several at once: each shape's cut only
// uses the shapes above it as the PDF drew them, so the shapes don't depend on each other.
async function knockOut(P, svg, toPaper, skip, onProgress) {
  const items = [];
  let index = 0;
  const drawables = [...svg.querySelectorAll("path, image")], pause = pauser(onProgress, "reading");
  for (const [n, el] of drawables.entries()) {
    await pause(n, drawables.length);
    if (el.closest(skip)) continue;
    const glyph = el.tagName === "path" && el.classList.contains("glyph");
    const number = glyph ? -1 : index++;
    const style = getComputedStyle(el);
    if (style.display === "none" || parseFloat(style.opacity) === 0) continue; // (visibility is hidden on the host)
    const ctm = toPaper(el.getCTM());
    if (!ctm.isInvertible()) continue;
    let geom;
    if (el.tagName === "image") {
      const id = /url\(\s*["']?#([^"')]+)/.exec(el.getAttribute("clip-path") || "")?.[1];
      const own = id && svg.querySelector(`clipPath[id="${CSS.escape(id)}"] > path`);
      if (own) geom = new P.CompoundPath({ pathData: own.getAttribute("d") || "", insert: false });
      else { const bb = el.getBBox(); geom = new P.Path.Rectangle({ point: [bb.x, bb.y], size: [bb.width, bb.height], insert: false }); }
    } else {
      geom = new P.CompoundPath({ pathData: el.getAttribute("d") || "", insert: false });
      geom.fillRule = style.fillRule === "evenodd" ? "evenodd" : "nonzero";
    }
    geom.transform(ctm);
    if (isEmpty(geom)) continue;
    const filled = el.tagName === "image" || (style.fill !== "none" && parseFloat(style.fillOpacity) !== 0);
    const stroked = el.tagName === "path" && style.stroke !== "none";
    // Text drawn as shapes (glyphs) is cut too, so text the PDF hides doesn't show. Editable text can't
    // be cut: it has no glyphs, and these edits are only carried over to shapes and images.
    items.push({ el, number, ctm, geom, bounds: geom.bounds, cutter: filled, target: filled && !stroked });
  }
  const edits = new Map();
  edits.count = index; // shapes and images numbered, for applyEdits to check against
  edits.failed = 0;
  // The shapes on top that overlap each target, found through a grid of cells: comparing every pair
  // took most of the time on long PDFs (tens of thousands of letters drawn as shapes).
  const tasks = [];
  if (items.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const { bounds: b } of items) { x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom); }
    const size = Math.max(Math.sqrt(((x1 - x0) * (y1 - y0)) / items.length) * 2, 1e-3);
    const span = (b) => [Math.floor((b.left - x0) / size), Math.floor((b.top - y0) / size), Math.floor((b.right - x0) / size), Math.floor((b.bottom - y0) / size)];
    const grid = new Map();
    items.forEach((it, j) => {
      if (!it.cutter) return;
      const [a, b, c, d] = span(it.bounds);
      for (let x = a; x <= c; x++) for (let y = b; y <= d; y++) {
        const k = x * 1048576 + y;
        if (grid.has(k)) grid.get(k).push(j); else grid.set(k, [j]);
      }
    });
    for (let i = 0; i < items.length; i++) {
      const t = items[i];
      if (!t.target) continue;
      const found = new Set(), [a, b, c, d] = span(t.bounds);
      for (let x = a; x <= c; x++) for (let y = b; y <= d; y++)
        for (const j of grid.get(x * 1048576 + y) ?? []) if (j > i && !found.has(j) && items[j].bounds.intersects(t.bounds)) found.add(j);
      if (found.size) tasks.push({ i, cutters: [...found].sort((p, q) => p - q) });
    }
  }
  if (!tasks.length) return edits;
  const shapes = items.map((it) => ({ d: it.geom.pathData, evenodd: it.geom.fillRule === "evenodd" }));
  const results = await runInWorkers(shapes, tasks, onProgress);
  for (const { i } of tasks) {
    const t = items[i], r = results.get(i);
    if (!r || r.same) continue;
    if (r.failed) { console.warn("knockout failed for one shape, left whole:", r.failed); edits.failed++; continue; }
    if (r.remove) {
      if (t.number >= 0) edits.set(t.number, { remove: true });
      t.el.remove();
      continue;
    }
    const d = new P.CompoundPath({ pathData: r.d, insert: false }).transform(t.ctm.inverted()).pathData;
    if (t.el.tagName === "image") { edits.set(t.number, { clip: d }); setImageClip(svg, t.el, d); }
    else {
      if (t.number >= 0) edits.set(t.number, { d });
      t.el.setAttribute("d", d);
      t.el.setAttribute("fill-rule", "evenodd");
    }
  }
  return edits;
}

const area = (item) => item.area ?? 0;

// Long loops pause about every 50 ms so the page can repaint and show progress. A message, not
// setTimeout, which browsers slow to once a second in a tab that isn't showing.
function pauser(onProgress, stage) {
  let last = performance.now();
  return async (done, total) => {
    if (!onProgress || performance.now() - last < 50) return;
    onProgress(done, total, stage);
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    last = performance.now();
  };
}

// Runs knockout tasks in a few workers at once and resolves to Map(i -> answer). A task that takes
// longer than KNOCKOUT_TASK_MS (Paper.js can loop forever on some overlapping edges) is given up:
// its worker is stopped, the shape is left whole ({ failed }), and a new worker takes the rest.
const KNOCKOUT_TASK_MS = 20000, WORKER_URL = new URL("./knockout-worker.js", import.meta.url);
function runInWorkers(shapes, tasks, onProgress) {
  return new Promise((resolve) => {
    const results = new Map(), queue = [...tasks];
    // A few tasks each, so a small job doesn't start more workers than it needs.
    const n = Math.max(1, Math.min(Math.ceil(tasks.length / 8), (navigator.hardwareConcurrency || 2) - 1, 8));
    let running = 0;
    const finish = (i, r) => {
      results.set(i, r);
      onProgress?.(results.size, tasks.length, "knockout");
      if (results.size === tasks.length) resolve(results);
    };
    const start = () => {
      const w = new Worker(WORKER_URL);
      running++;
      let task = null, timer = 0;
      const next = () => {
        task = queue.shift();
        if (!task) { w.terminate(); running--; return; }
        timer = setTimeout(() => {
          w.terminate(); running--;
          finish(task.i, { failed: `took longer than ${KNOCKOUT_TASK_MS / 1000} s` });
          if (queue.length) start();
        }, KNOCKOUT_TASK_MS);
        w.postMessage({ ...task, shapes: Object.fromEntries([task.i, ...task.cutters].map((j) => [j, shapes[j]])) });
      };
      w.onmessage = ({ data }) => { clearTimeout(timer); finish(data.i, data); next(); };
      w.onerror = (e) => {
        e.preventDefault?.();
        clearTimeout(timer); w.terminate(); running--;
        if (task) finish(task.i, { failed: e.message || "worker error" });
        if (queue.length) start();
      };
      next();
    };
    for (let k = 0; k < n; k++) start();
  });
}

// Apply knockout edits (from the same drawing with text drawn as shapes) to this SVG. Returns null if
// the drawings don't line up (a different number of shapes and images), leaving the SVG as it was.
export function applyEdits(svgText, edits, skip = "clipPath, defs, mask, pattern, symbol, marker") {
  if (!edits.size) return svgText;
  const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-100000px;top:0;width:0;height:0;overflow:hidden;visibility:hidden";
  const svg = document.importNode(parsed, true);
  host.appendChild(svg);
  document.body.appendChild(host);
  try {
    const els = drawables(svg, skip);
    if (edits.count !== undefined ? els.length !== edits.count : Math.max(...edits.keys()) >= els.length) return null;
    for (const [n, e] of edits) {
      const want = e.clip !== undefined ? "image" : "path";
      if (!e.remove && els[n].tagName !== want) return null;
    }
    for (const [n, e] of edits) {
      const el = els[n];
      if (e.remove) el.remove();
      else if (e.clip !== undefined) setImageClip(svg, el, e.clip);
      else { el.setAttribute("d", e.d); el.setAttribute("fill-rule", "evenodd"); }
    }
    return new XMLSerializer().serializeToString(svg);
  } finally {
    host.remove();
  }
}

// The number of shapes and images, as applyEdits counts them.
export function countDrawables(svgText, skip = "clipPath, defs, mask, pattern, symbol, marker") {
  const svg = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  return drawables(svg, skip).length;
}

// Paper.js's open-path intersect (trace: false) keeps the piece that wraps around a closed path's
// start point even when that piece lies outside the clip. Drop every piece that lies outside.
// Cut stroked (unfilled) paths to a region. Paper.js throws on some subpaths that only touch the
// region's edge (e.g. a grid line tangent to a circular clip); when it does, clip each subpath on
// its own, and keep a subpath that still fails only if it lies entirely inside the region.
function clipOpen(P, item, region) {
  try { return keepInside(P, item.intersect(region, { trace: false, insert: false }), region); } catch { /* fall back below */ }
  const pieces = [];
  for (const sub of item.children ? [...item.children] : [item]) {
    try {
      const res = keepInside(P, sub.intersect(region, { trace: false, insert: false }), region);
      if (res) pieces.push(...res.children);
    } catch {
      const L = sub.length;
      const inside = [...Array(17)].every((_, i) => region.contains(sub.getPointAt((L * i) / 16)));
      if (L > EPS && inside) pieces.push(sub);
    }
  }
  return new P.CompoundPath({ children: pieces.map((p) => p.clone({ insert: false })), insert: false });
}

function keepInside(P, item, region) {
  if (!item) return item;
  // Test three points, not just the middle: a line that only touches the region (tangent) has its
  // middle exactly on the edge, which counts as inside.
  const pieces = (item.children ? [...item.children] : [item]).filter((p) => {
    const L = p.length;
    return L < EPS || [0.25, 0.5, 0.75].every((f) => region.contains(p.getPointAt(L * f)));
  });
  return new P.CompoundPath({ children: pieces.map((p) => p.clone({ insert: false })), insert: false });
}

function isEmpty(item) {
  return !item || (item.children ? item.children.every((c) => !c.segments.length) : !item.segments.length);
}

// Split each subpath into the "on" intervals of the dash pattern.
function dashify(P, item, arr, offset) {
  if (arr.length % 2) arr = arr.concat(arr);
  const total = arr.reduce((a, b) => a + b, 0);
  const pieces = [];
  const paths = item.children ? item.children : [item];
  for (const src of paths) {
    const path = src.clone({ insert: false });
    if (path.closed) { // open it at its start so the closing edge is part of the length
      path.add(new P.Segment(path.firstSegment.point, path.firstSegment.handleIn, null));
      path.closed = false;
    }
    const L = path.length;
    if (L < EPS) continue;
    let pos = -(((offset % total) + total) % total);
    for (let i = 0; pos < L; i++) {
      const len = arr[i % arr.length];
      const a = Math.max(pos, 0), b = Math.min(pos + len, L);
      if (i % 2 === 0 && b - a > EPS) {
        const piece = path.clone({ insert: false });
        if (b < L - EPS) piece.splitAt(b)?.remove();
        const dash = a > EPS ? piece.splitAt(a) : piece;
        if (dash) pieces.push(dash);
      }
      pos += len;
    }
  }
  return new P.CompoundPath({ children: pieces, insert: false });
}
