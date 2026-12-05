// Geometry worker: the Paper.js work of flatten.js bakeGeometry(), off the page, several at once.
// The page reads the drawing (styles, transforms, clips) and sends tasks in chunks:
//   { kind: "paths", tasks, regions }: one task per path: split dashes, cut to its clip regions,
//     outline a thick line. regions: the clip regions the chunk uses, by id (kept for later chunks).
//   { kind: "knockout", tasks, shapes }: one task per filled shape: cut what's painted on top out of
//     it. shapes: the outlines the chunk uses (the shapes and their cutters), by index.
//   { kind: "lbrn2", tasks }: one task per path of a LightBurn project: its VertList and PrimList,
//     the path data d transformed by m (to mm, y up). Answers { verts, prims }, or {} when the path
//     draws nothing.
// run numbers the page's passes: the page keeps its workers between passes, and region ids only
// hold within one run.
// Every task is answered on its own as soon as it's done ({ i, ... }), so when one never ends the
// page knows which: it stops the worker, gives that task up and sends the rest again (Paper.js
// booleans can loop forever on some overlapping edges). Knockout geometry is in page (screen) space.
/* global paper, paperjsOffset */
importScripts("vendor/paper-core-0.12.18.min.js", "vendor/paperjs-offset-2.2.2.min.js");
const P = paper;
P.setup(new P.Size(1, 1)); // headless, used only for geometry
const EPS = 1e-6;

const area = (item) => item.area ?? 0;
const isEmpty = (item) => !item || (item.children ? item.children.every((c) => !c.segments.length) : !item.segments.length);
const parse = ({ d, evenodd }) => {
  const g = new P.CompoundPath({ pathData: d, insert: false });
  g.fillRule = evenodd ? "evenodd" : "nonzero";
  return g;
};
const regions = new Map(); // id -> region, for every chunk of the same run
let regionsRun = 0;

onmessage = ({ data }) => {
  if (data.kind === "paths") {
    if (data.run !== regionsRun) { regions.clear(); regionsRun = data.run; }
    for (const [id, r] of Object.entries(data.regions)) if (!regions.has(id)) regions.set(id, parse(r));
    for (const t of data.tasks) postMessage({ i: t.i, ...attempt(() => pathTask(t)) });
  } else if (data.kind === "lbrn2") {
    for (const t of data.tasks) postMessage({ i: t.i, ...attempt(() => vertexLists(t)) });
  } else {
    const shapes = new Map(Object.entries(data.shapes).map(([k, s]) => [+k, parse(s)]));
    for (const t of data.tasks) postMessage({ i: t.i, ...attempt(() => knockout(t, shapes)) });
  }
};
const attempt = (f) => { try { return f(); } catch (e) { return { failed: String(e?.message ?? e) }; } };

// ---------- paths: dashes, clips, thick lines ----------

// One path, in its own coordinates; ctm takes it to page space, where its clip regions are.
// Answers { remove } (nothing left), { d } new outline, { dashed } (drop its dash style),
// { outline } the thick line's outline, { warn }.
function pathTask({ d, evenodd, ctm, dash, regions: ids, filled, outline }) {
  let item = parse({ d, evenodd });
  let changed = false;
  const out = {};
  if (dash) { item = dashify(item, dash.arr, dash.offset); out.dashed = changed = true; }
  if (ids.length) {
    const m = new P.Matrix(...ctm);
    item.transform(m);
    for (const id of ids) {
      const r = regions.get(String(id));
      if (!item.bounds.intersects(r.bounds)) return { remove: true };
      if (isRect(r) && r.bounds.expand(0.02).contains(item.bounds)) continue;
      item = filled ? item.intersect(r, { insert: false }) : clipOpen(item, r);
      changed = true;
      if (isEmpty(item)) return { remove: true };
    }
    item.transform(m.inverted());
  }
  if (changed) {
    if (isEmpty(item)) return { remove: true };
    out.d = item.pathData;
  }
  if (outline) Object.assign(out, outlineStroke(item, outline));
  return out;
}

const isRect = (r) => {
  const b = r.bounds;
  return Math.abs(Math.abs(r.area) - b.width * b.height) <= 1e-6 * b.width * b.height;
};

// The outline of a thick line (stroke width in the path's own units). { outline } or { warn }.
function outlineStroke(item, { width, linecap, linejoin, limit }) {
  if (isEmpty(item)) return {};
  const cap = linecap === "round" ? "round" : "butt";
  const join = { round: "round", bevel: "bevel" }[linejoin] || "miter";
  // paperjs-offset has no square caps: extend each open end by half the width, then cut it square.
  let src = item;
  if (linecap === "square") {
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
  const opts = { join, cap, limit, insert: false };
  const offset = (p) => { try { return paperjsOffset.offsetStroke(p, width / 2, opts); } catch { return null; } };
  const plausible = (o, p) => {
    if (!o || isEmpty(o)) return false;
    const expect = p.length * width, a = Math.abs(area(o));
    return p.bounds.expand(width * (Math.max(limit, 1) + 1)).contains(o.bounds)
      && a <= expect * 1.5 + 4 * width * width * limit && a >= expect * 0.25;
  };
  let result = null;
  for (const piece of src.children ? [...src.children] : [src]) {
    if (piece.length < EPS) continue;
    let o = offset(piece);
    if (!plausible(o, piece)) {
      const flat = piece.clone({ insert: false });
      flat.flatten(Math.max(width * 0.05, EPS));
      o = offset(flat);
      if (!plausible(o, flat)) return { warn: "couldn't outline a line, kept as a line" };
    }
    result = result ? result.unite(o, { insert: false }) : o;
  }
  return result && !isEmpty(result) ? { outline: result.pathData } : {};
}

function clipOpen(item, region) {
  try { return keepInside(item.intersect(region, { trace: false, insert: false }), region); } catch { /* fall back below */ }
  const pieces = [];
  for (const sub of item.children ? [...item.children] : [item]) {
    try {
      const res = keepInside(sub.intersect(region, { trace: false, insert: false }), region);
      if (res) pieces.push(...res.children);
    } catch {
      const L = sub.length;
      const inside = [...Array(17)].every((_, i) => region.contains(sub.getPointAt((L * i) / 16)));
      if (L > EPS && inside) pieces.push(sub);
    }
  }
  return new P.CompoundPath({ children: pieces.map((p) => p.clone({ insert: false })), insert: false });
}

function keepInside(item, region) {
  if (!item) return item;
  // Test three points, not just the middle: a line that only touches the region (tangent) has its
  // middle exactly on the edge, which counts as inside.
  const pieces = (item.children ? [...item.children] : [item]).filter((p) => {
    const L = p.length;
    return L < EPS || [0.25, 0.5, 0.75].every((f) => region.contains(p.getPointAt(L * f)));
  });
  return new P.CompoundPath({ children: pieces.map((p) => p.clone({ insert: false })), insert: false });
}

// Split each subpath into the "on" intervals of the dash pattern.
function dashify(item, arr, offset) {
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

// ---------- knockout ----------

// A shape that is exactly its bounding box: one subpath of straight lines with the box's area.
const rectangle = (g) => {
  const parts = g.children ?? [g], b = g.bounds;
  if (parts.length !== 1 || parts[0].segments.some((s) => !s.handleIn.isZero() || !s.handleOut.isZero())) return false;
  const box = b.width * b.height;
  return box > 0 && Math.abs(Math.abs(area(g)) - box) <= 1e-6 * box;
};
const inside = (a, b) => a.left >= b.left - 1e-6 && a.right <= b.right + 1e-6 && a.top >= b.top - 1e-6 && a.bottom <= b.bottom + 1e-6;

// Answers { same } (nothing cut), { remove } (all covered) or { d } (page space).
function knockout({ i, cutters: all }, shapes) {
  const t = shapes.get(i), box = (j) => shapes.get(j).bounds, rect = new Map(all.map((j) => [j, rectangle(shapes.get(j))]));
  // A rectangle on top that covers the whole shape hides it.
  if (all.some((j) => rect.get(j) && inside(box(i), box(j)))) return { remove: true };
  // Cutters inside a rectangle cutter add nothing to what is cut away: leave them out. Many stacked
  // rectangles sharing edges make Paper.js's boolean crawl (a background drawn as 40 full-width
  // bands took minutes per shape).
  const rects = all.filter((j) => rect.get(j));
  const cutters = all.filter((j) => !rects.some((k) => k !== j && inside(box(j), box(k))
    && (!rect.get(j) || !inside(box(k), box(j)) || k < j)));
  // One subtraction of everything on top: each cutter turned clockwise (holes the other way), so
  // together under the nonzero rule they are their union.
  const union = new P.CompoundPath({ insert: false, fillRule: "nonzero" });
  for (const j of cutters) {
    const o = shapes.get(j).clone({ insert: false });
    o.reorient(o.fillRule !== "evenodd", true);
    union.addChildren((o.children ? [...o.children] : [o]).map((p) => p.clone({ insert: false })));
  }
  const result = t.subtract(union, { insert: false });
  const before = Math.abs(area(t)), after = Math.abs(area(result));
  if (Math.abs(after - before) <= 1e-6 * before + 1e-9) return { same: true };
  if (isEmpty(result) || after < 1e-9) return { remove: true };
  return { d: result.pathData };
}

// ---------- LightBurn project paths ----------

// As lbrn2.js writes numbers: at most 6 decimals, no trailing zeros, no "-0".
const num = (n) => {
  const s = (Math.round(n * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};

// The same lists as lbrn2.js pathShape(): vertices with their control points (absolute), and
// primitives L (line) or B (Bezier) between vertex indexes; a closed subpath ends on its first vertex.
function vertexLists({ d, m }) {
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
  return prims ? { verts, prims } : {};
}
