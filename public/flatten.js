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
//     outline; 0 = off. Uses paperjs-offset, in the geometry worker.
//   knockout: cut what's painted on top out of the filled shapes and images below it (see knockOut).
//   imageMasks: give every clipped image one clip of its own (its mask), even with clip off, which
//     otherwise leaves clips where MuPDF puts them. A mask hides part of a photo without changing it.
//   wantEdits: return { svg, edits } instead of the SVG, edits being what knockout changed (see
//     applyEdits, which carries them over to the same drawing with editable text).
//   dedupe: shapes drawn more than once in the same place keep only their last copy (see
//     dropDuplicates); stats.duplicates is set to how many copies went.
//   onProgress(done, total, stage): how far it has got; stage is "reading-paths" or "paths" (clips,
//     dashes, thick lines: reading, then cutting), "reading" or "knockout" (the same for knockout).
// Async: knockout runs in workers. edits.failed counts shapes knockout had to leave whole.
export async function bakeGeometry(svgText, { clip = true, dashes = true, outlineStrokes = 0, knockout = false, imageMasks = false, wantEdits = false, dedupe = false, stats = {}, onProgress } = {}) {
  if (!clip && !dashes && !outlineStrokes && !knockout && !imageMasks && !dedupe) return wantEdits ? { svg: svgText, edits: new Map() } : svgText;
  const P = window.paper;
  P.setup(new P.Size(1, 1)); // headless Paper project, used only for geometry

  // The SVG must be in the live document for getCTM() and computed styles to work.
  const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-100000px;top:0;width:0;height:0;overflow:hidden;visibility:hidden";
  const svg = document.adoptNode(parsed);
  host.appendChild(svg);
  document.body.appendChild(host);

  try {
    const regionCache = new Map();
    const toPaper = (m) => new P.Matrix(m.a, m.b, m.c, m.d, m.e, m.f);
    const skip = "clipPath, defs, mask, pattern, symbol, marker";
    // First, so the copies dropped aren't cut, dashed or outlined for nothing.
    if (dedupe) stats.duplicates = dropDuplicates(svg, skip);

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

    // Every path is read first and changed afterwards, all at once: reading a style after a change
    // makes the browser work out the styles again, which made this pass five times slower in
    // LightBurn's browser. Paths with something to do (dashes, a clip, a thick line) go to the
    // geometry workers; the rest (most letters drawn as shapes) are left alone.
    const svgInv = svg.getCTM().inverse(), regionIds = new Map(), regionData = [];
    const regionId = (r) => {
      if (!regionIds.has(r)) { regionIds.set(r, regionData.length); regionData.push({ d: r.pathData, evenodd: r.fillRule === "evenodd" }); }
      return regionIds.get(r);
    };
    const paths = [...svg.querySelectorAll("path")], pathTasks = [], looks = [], pause = pauser(onProgress, "reading-paths");
    for (const [i, el] of paths.entries()) {
      await pause(i, paths.length);
      if (el.closest(skip)) continue;
      const style = getComputedStyle(el);
      const filled = style.fill !== "none";
      const dashArr = style.strokeDasharray && style.strokeDasharray !== "none"
        ? style.strokeDasharray.split(/[\s,]+/).map(parseFloat).filter((v) => v >= 0) : null;
      const dash = dashes && dashArr?.length && !filled && dashArr.some((v) => v > 0)
        ? { arr: dashArr, offset: parseFloat(style.strokeDashoffset) || 0 } : null;
      const regions = clip ? clipRegions(el) : [];
      // A line at least outlineStrokes mm wide on the page becomes the outline of its stroke
      // (thinner lines are usually cut lines, and stay lines).
      let outline = null;
      if (outlineStrokes && style.stroke !== "none") {
        const width = parseFloat(style.strokeWidth) || 0;
        const m = svgInv.multiply(el.getCTM()); // own coordinates -> viewBox (points)
        if (width * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * PT_TO_MM >= outlineStrokes)
          outline = { width, linecap: style.strokeLinecap, linejoin: style.strokeLinejoin, limit: parseFloat(style.strokeMiterlimit) || 4 };
      }
      if (!dash && !regions.length && !outline) continue;
      const ctm = regions.length ? el.getCTM() : null;
      pathTasks.push({ i, d: el.getAttribute("d") || "", evenodd: style.fillRule === "evenodd", filled, dash, outline,
        ctm: ctm && [ctm.a, ctm.b, ctm.c, ctm.d, ctm.e, ctm.f], regions: regions.map(regionId) });
      if (outline) looks[i] = { fill: style.fill, stroke: style.stroke, strokeOpacity: style.strokeOpacity };
    }
    const done = await runInWorkers("paths", pathTasks, (chunk) => {
      const regions = {};
      for (const t of chunk) for (const id of t.regions) regions[id] = regionData[id];
      return { regions };
    }, onProgress, 200);
    for (const { i } of pathTasks) {
      const el = paths[i], r = done.get(i);
      if (r.failed) { console.warn("couldn't cut a path to its clip or dashes, left as it was:", r.failed); continue; }
      if (r.remove) { el.remove(); continue; }
      if (r.dashed) {
        el.removeAttribute("stroke-dasharray");
        el.removeAttribute("stroke-dashoffset");
        el.style.removeProperty("stroke-dasharray");
      }
      if (r.d) el.setAttribute("d", r.d);
      if (r.warn) console.warn(r.warn);
      if (r.outline) applyOutline(el, looks[i], r.outline);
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

// Shapes drawn more than once in the same place with the same paint (a drawing program's loop that
// draws a grid line on every pass, say) keep only their last copy, so a laser doesn't cut or engrave
// them again and again. Only exact copies count: the same element (but for its id) inside the same
// chain of groups (transforms, clips, paint). The last copy is what ends up on top, so with opaque
// paint the drawing looks just the same. Copies that let what's below show through (opacity, a
// blend mode, a mask or filter, a gradient or pattern) all stay: each one changes the look. Letters
// (class glyph) are left alone, so the same drawing with text kept as text loses the same shapes.
// Returns how many copies were removed.
const DUP_SHAPES = "path:not(.glyph), line, polyline, polygon, rect, circle, ellipse";
const SEE_THROUGH = /opacity(?:="|:\s*)(?!1(?:\.0*)?(?:[";\s]|$))|mix-blend-mode|\bmask[=:]|\bfilter[=:]|(?:fill|stroke)(?:="|:\s*)url/;
function dropDuplicates(svg, skip) {
  const own = (el) => {
    let k = el.tagName;
    for (const a of el.attributes) if (a.name !== "id") k += ` ${a.name}="${a.value}"`;
    return k;
  };
  const chains = new Map();
  const chain = (g) => {
    if (!g || g === svg) return "";
    if (!chains.has(g)) chains.set(g, chain(g.parentElement) + "|" + own(g));
    return chains.get(g);
  };
  const copies = new Map(); // key -> the elements drawn with it, in order
  for (const el of svg.querySelectorAll(DUP_SHAPES)) {
    if (el.closest(skip)) continue;
    const key = own(el) + chain(el.parentElement);
    if (SEE_THROUGH.test(key)) continue;
    const list = copies.get(key);
    if (list) list.push(el); else copies.set(key, [el]);
  }
  let removed = 0;
  for (const list of copies.values()) for (let k = 0; k < list.length - 1; k++, removed++) list[k].remove();
  return removed;
}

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

// A thick line becomes the filled outline of its stroke (d, from the geometry worker). A path that
// is also filled keeps its fill and gets the outline as a new path just above it. look: the path's
// fill, stroke and stroke-opacity as read before any change.
function applyOutline(el, look, d) {
  const target = look.fill !== "none" ? el.parentNode.insertBefore(el.cloneNode(false), el.nextSibling) : el;
  if (target !== el) el.setAttribute("stroke", "none");
  target.setAttribute("d", d);
  target.setAttribute("fill", look.stroke);
  target.setAttribute("fill-rule", "nonzero");
  if (look.strokeOpacity !== "1") target.setAttribute("fill-opacity", look.strokeOpacity);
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
// left whole because cutting them failed or took longer than TASK_MS.
// The cutting itself runs in the geometry workers, several at once: each shape's cut only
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
  const results = await runInWorkers("knockout", tasks, (chunk) => {
    const used = {};
    for (const t of chunk) for (const j of [t.i, ...t.cutters]) used[j] = shapes[j];
    return { shapes: used };
  }, onProgress, 20);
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
export function pauser(onProgress, stage) {
  let last = performance.now();
  return async (done, total) => {
    if (!onProgress || performance.now() - last < 50) return;
    onProgress(done, total, stage);
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    last = performance.now();
  };
}

// Runs tasks ({ i, ... }) in the geometry workers (geometry-worker.js), a few at once, and resolves to
// Map(i -> answer). Tasks go chunkSize at a time; pack(chunk) adds what the chunk's tasks share (clip
// regions, shapes). Each task is answered as soon as it's done, so a task that takes longer than
// TASK_MS (Paper.js can loop forever on some overlapping edges) is known: its worker is stopped, the
// task gets { failed }, and a new worker takes the rest of its chunk.
const TASK_MS = 20000, WORKER_URL = new URL("./geometry-worker.js", import.meta.url);
// One small pool of workers for every pass, kept between passes and stopped after IDLE_MS without
// work. Each worker costs a lot of memory in LightBurn's browser (about 450 MB with Paper.js loaded),
// and the page dies at about 4 GB: 8 workers for one pass and 8 new ones for the next crashed it.
const POOL_SIZE = Math.max(1, Math.min((navigator.hardwareConcurrency || 2) - 1, 4)), IDLE_MS = 10000;
const idle = [];
let idleTimer = 0, runs = 0;
const takeWorker = () => { clearTimeout(idleTimer); return idle.pop() ?? new Worker(WORKER_URL); };
const giveBack = (w) => {
  w.onmessage = w.onerror = null;
  idle.push(w);
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { for (const x of idle.splice(0)) x.terminate(); }, IDLE_MS);
};
export function runInWorkers(kind, tasks, pack, onProgress, chunkSize) {
  return new Promise((resolve) => {
    const results = new Map(), queue = [...tasks];
    if (!tasks.length) { resolve(results); return; }
    // Two chunks each at least, so a small job doesn't start more workers than it needs.
    const n = Math.max(1, Math.min(Math.ceil(tasks.length / chunkSize / 2), POOL_SIZE));
    const run = ++runs; // tells a reused worker that clip regions from an earlier run don't apply
    let shown = 0;
    const finish = (i, r) => {
      if (results.has(i)) return;
      results.set(i, r);
      // At most every 100 ms: one update per answer kept the page busy.
      if (onProgress && (performance.now() - shown > 100 || results.size === tasks.length)) {
        shown = performance.now();
        onProgress(results.size, tasks.length, kind);
      }
      if (results.size === tasks.length) resolve(results);
    };
    const start = () => {
      const w = takeWorker();
      let chunk = [], left = 0, timer = 0;
      const unanswered = () => chunk.filter((t) => !results.has(t.i));
      const arm = () => { clearTimeout(timer); timer = setTimeout(stuck, TASK_MS); };
      const stuck = () => {
        w.terminate();
        const [hung, ...rest] = unanswered(); // answered in order: the first one left is the one running
        queue.unshift(...rest);
        if (hung) finish(hung.i, { failed: `took longer than ${TASK_MS / 1000} s` });
        if (queue.length) start();
      };
      const next = () => {
        chunk = queue.splice(0, chunkSize);
        left = chunk.length;
        if (!left) { clearTimeout(timer); giveBack(w); return; }
        arm();
        w.postMessage({ kind, run, tasks: chunk, ...pack(chunk) });
      };
      w.onmessage = ({ data }) => {
        finish(data.i, data);
        if (--left === 0) next(); else arm();
      };
      // The worker itself failed (it couldn't load, or ran out of memory): give up on what's left.
      w.onerror = (e) => {
        e.preventDefault?.();
        clearTimeout(timer); w.terminate();
        const why = e.message || "worker error";
        for (const t of [...unanswered(), ...queue.splice(0)]) finish(t.i, { failed: why });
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
  const svg = document.adoptNode(parsed);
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
function isEmpty(item) {
  return !item || (item.children ? item.children.every((c) => !c.segments.length) : !item.segments.length);
}
