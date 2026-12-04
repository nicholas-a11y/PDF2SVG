// Knockout worker: cuts what is painted on top out of one filled shape at a time, with Paper.js.
// flatten.js knockOut() reads the drawing from the page and sends one task per shape: { i, cutters,
// shapes }, shapes holding the outlines of the shape and of its cutters only (sending every shape
// to every worker ran out of memory on a 117-page PDF). The answer is the shape's new outline.
// Geometry is in page (screen) space. A task that never ends is stopped from outside, by
// terminating the worker (Paper.js booleans can loop forever on some overlapping edges).
/* global paper */
importScripts("vendor/paper-core-0.12.18.min.js");
paper.setup(new paper.Size(1, 1)); // headless, used only for geometry

const area = (item) => item.area ?? 0;
const isEmpty = (item) => !item || (item.children ? item.children.every((c) => !c.segments.length) : !item.segments.length);
// A shape that is exactly its bounding box: one subpath of straight lines with the box's area.
const rectangle = (g, b) => {
  const parts = g.children ?? [g];
  if (parts.length !== 1 || parts[0].segments.some((s) => !s.handleIn.isZero() || !s.handleOut.isZero())) return false;
  const box = b.width * b.height;
  return box > 0 && Math.abs(Math.abs(area(g)) - box) <= 1e-6 * box;
};
const inside = (a, b) => a.left >= b.left - 1e-6 && a.right <= b.right + 1e-6 && a.top >= b.top - 1e-6 && a.bottom <= b.bottom + 1e-6;

onmessage = ({ data }) => {
  const { i } = data, geoms = [], boxes = [], isRect = [];
  for (const [k, { d, evenodd }] of Object.entries(data.shapes)) {
    const g = new paper.CompoundPath({ pathData: d, insert: false });
    g.fillRule = evenodd ? "evenodd" : "nonzero";
    geoms[k] = g; boxes[k] = g.bounds; isRect[k] = rectangle(g, g.bounds);
  }
  const t = geoms[i];
  try {
    // A rectangle on top that covers the whole shape hides it.
    if (data.cutters.some((j) => isRect[j] && inside(boxes[i], boxes[j]))) { postMessage({ i, remove: true }); return; }
    // Cutters inside a rectangle cutter add nothing to what is cut away: leave them out. Many
    // stacked rectangles sharing edges make Paper.js's boolean crawl (a background drawn as 40
    // full-width bands took minutes per shape).
    const rects = data.cutters.filter((j) => isRect[j]);
    const cutters = data.cutters.filter((j) => !rects.some((k) => k !== j && inside(boxes[j], boxes[k])
      && (!isRect[j] || !inside(boxes[k], boxes[j]) || k < j)));
    // One subtraction of everything on top: each cutter turned clockwise (holes the other way),
    // so together under the nonzero rule they are their union.
    const all = new paper.CompoundPath({ insert: false, fillRule: "nonzero" });
    for (const j of cutters) {
      const o = geoms[j].clone({ insert: false });
      o.reorient(o.fillRule !== "evenodd", true);
      all.addChildren((o.children ? [...o.children] : [o]).map((p) => p.clone({ insert: false })));
    }
    const result = t.subtract(all, { insert: false });
    const before = Math.abs(area(t)), after = Math.abs(area(result));
    if (Math.abs(after - before) <= 1e-6 * before + 1e-9) postMessage({ i, same: true }); // nothing cut
    else if (isEmpty(result) || after < 1e-9) postMessage({ i, remove: true });
    else postMessage({ i, d: result.pathData });
  } catch (e) {
    postMessage({ i, failed: String(e?.message ?? e) });
  }
};
