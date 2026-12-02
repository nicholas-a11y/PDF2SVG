// Bake clipping and dashes into real geometry.
//
// Laser software often doesn't apply SVG clip-path or stroke-dasharray (clipped drawings come in in
// full and dashed lines come in solid). This rewrites the SVG so the shapes
// themselves are what the PDF shows: paths are cut against their clip regions (curves stay curves)
// and dashed strokes become separate dash segments. Clipped images keep one clip directly on the
// <image>, which laser software can use as an image mask. Requires Paper.js as the global `paper`.

const EPS = 1e-6;

export function bakeGeometry(svgText, { clip = true, dashes = true } = {}) {
  if (!clip && !dashes) return svgText;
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

    for (const el of [...svg.querySelectorAll("path")]) {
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
    }

    if (clip) {
      // Images can't be cut like paths. Instead, all clips that apply to an image (its own and its
      // ancestors') are combined into one region, trimmed to the image, and attached to the <image>
      // itself as a single-path clipPath in the image's own coordinates. Laser software is more likely
      // to honour a clip there (as an image mask) than on a parent <g>, which is where MuPDF
      // puts them. Images entirely outside their clip (e.g. off the page) are removed.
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
        if (!area) { img.remove(); continue; }
        if (cut) imageClips.push({ img, d: area.transform(ctm.inverted()).pathData });
      }
      for (const n of [...svg.querySelectorAll("[clip-path]")]) n.removeAttribute("clip-path");
      for (const cp of [...svg.querySelectorAll("clipPath")]) cp.remove();
      if (imageClips.length) {
        const NS = "http://www.w3.org/2000/svg";
        let defs = svg.querySelector(":scope > defs");
        if (!defs) svg.insertBefore(defs = document.createElementNS(NS, "defs"), svg.firstChild);
        imageClips.forEach(({ img, d }, i) => {
          const cp = document.createElementNS(NS, "clipPath");
          cp.id = `image_clip_${i + 1}`;
          const p = cp.appendChild(document.createElementNS(NS, "path"));
          p.setAttribute("clip-rule", "evenodd");
          p.setAttribute("d", d);
          defs.appendChild(cp);
          img.setAttribute("clip-path", `url(#${cp.id})`);
        });
      }
      for (const d of [...svg.querySelectorAll("defs")]) if (!d.children.length) d.remove();
    }

    return new XMLSerializer().serializeToString(svg);
  } finally {
    host.remove();
    P.project.remove();
  }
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
