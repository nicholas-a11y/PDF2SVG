// End-to-end: serve index.html, open it in headless Edge, convert test PDFs, check the SVGs.
import puppeteer from "puppeteer-core";
import http from "http";
import fs from "fs";
import path from "path";

const root = path.resolve(import.meta.dirname, "..");
const site = path.join(root, "public");
const outDir = path.join(root, "test", "out");
fs.mkdirSync(outDir, { recursive: true });
const server = http.createServer((req, res) => {
  const f = path.join(site, decodeURIComponent(req.url.split("?")[0]));
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" }[path.extname(f)] || "application/octet-stream" }); res.end(d); } });
}).listen(8765);

const browser = await puppeteer.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true,
});
const page = await browser.newPage();
page.on("console", (m) => console.log("[page]", m.text()));
const cdp = await page.createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: outDir });
await page.goto("http://localhost:8765/index.html?lang=en"); // English, whatever the browser's language
await page.waitForFunction(() => /Ready/.test(document.getElementById("status").textContent), { timeout: 60000 });
console.log("converter loaded");
if (await page.$eval("#optAuto", (e) => e.checked)) throw new Error("Download automatically should be off by default in a normal browser");
await page.$eval("#optAuto", (e) => { e.checked = true; }); // save every SVG to test/out/
// The options are folded away under the Options button: open them, so they can be clicked.
if (!(await page.$eval("#optPanel", (e) => e.hidden))) throw new Error("the options should start folded away");
await page.click("#optToggle");

const pdfs = process.argv.slice(2).length ? process.argv.slice(2) : ["test/features.pdf", "test/multipage.pdf", "test/fonts.pdf", "test/clipped-images.pdf", "test/pdf2svg-demo.pdf"];
const input = await page.$("#file");

// The card's SVG as a native project (test/out/<name>.lbrn2), with a few sanity checks.
async function toLbrn2(name, { wantText = false, opts = {} } = {}) {
  const res = await page.$eval(".card img", async (img, opts) => {
    const svg = await fetch(img.src).then((r) => r.text());
    const text = await window.__toLbrn2(svg, opts);
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const bad = doc.querySelector("parsererror");
    const count = (sel) => doc.querySelectorAll(sel).length;
    return { text, error: bad && bad.textContent, shapes: count("Shape"), texts: count('Shape[Type="Text"]'),
      bitmaps: count('Shape[Type="Bitmap"]'), masks: count("Shape[MaskID]"),
      // drawn images: not the ones inside soft masks, patterns and other definitions
      images: [...new DOMParser().parseFromString(svg, "image/svg+xml").querySelectorAll("image")]
        .filter((i) => !i.parentElement.closest("clipPath, defs, mask, pattern, symbol, marker")).length };
  }, opts);
  fs.writeFileSync(path.join(outDir, name + ".lbrn2"), res.text);
  if (res.error) throw new Error(`${name}.lbrn2 isn't well-formed XML: ${res.error}`);
  if (!res.shapes) throw new Error(`${name}.lbrn2 has no shapes`);
  if (res.bitmaps !== res.images) throw new Error(`${name}.lbrn2 has ${res.bitmaps} bitmaps for ${res.images} images`);
  if (wantText && !res.texts) throw new Error(`${name}.lbrn2 has no text shapes`);
  console.log(`lbrn2: ${name} ${res.shapes} shapes, ${res.texts} text, ${res.bitmaps} bitmaps (${res.masks} masked)`);
}

for (const p of pdfs) {
  await input.uploadFile(path.resolve(root, p));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  console.log("status:", await page.$eval("#status", (e) => e.textContent));
  console.log("card:", await page.$eval(".card", (e) => e.innerText.replace(/\n/g, " | ")));
  // A new drop must replace the previous results, not add to them.
  const cards = await page.$$eval(".card", (els) => els.length);
  if (cards !== 1) throw new Error(`expected 1 result card after converting ${p}, found ${cards}`);
  await toLbrn2(path.basename(p, ".pdf"));
}

// Letters drawn as shapes: every contour closed (the outer edge of "e", "o", "a" too, not only the last).
if (!process.argv.slice(2).length) {
  const ds = [...fs.readFileSync(path.join(outDir, "features.svg"), "utf8").matchAll(/<path class="glyph" d="([^"]*)"/g)].map((m) => m[1]);
  const open = ds.filter((d) => d.split(/(?=[Mm])/).some((p) => p.trim() && !/[Zz]\s*$/.test(p)));
  if (!ds.length || open.length) throw new Error(`${open.length} of ${ds.length} letters have an open contour, e.g. ${open[0]?.slice(0, 80)}`);
  console.log(`letters: all ${ds.length} have closed contours`);
}

// Crop off: photos cropped to a shape still get their mask (only the page edge no longer crops).
if (!process.argv.slice(2).length) {
  await page.$eval("#optClip", (e) => { e.checked = false; e.dispatchEvent(new Event("change")); });
  await input.uploadFile(path.resolve(root, "test/clipped-images.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  await toLbrn2("clipped-images-nocrop");
  const masks = (f) => (fs.readFileSync(path.join(outDir, f), "utf8").match(/ MaskID="/g) || []).length;
  const on = masks("clipped-images.lbrn2"), off = masks("clipped-images-nocrop.lbrn2");
  if (off !== on - 1) throw new Error(`Crop off should keep every mask but the page-edge one: ${off} masks, ${on} with Crop on`);
  console.log(`crop off: ${off} of ${on} image masks kept (the page-edge crop goes)`);
  await page.$eval("#optClip", (e) => { e.checked = true; e.dispatchEvent(new Event("change")); });
  await new Promise((r) => setTimeout(r, 1500));
}

// Page outlines: one rectangle per page, added after cropping so none is cut away.
// Switched on after converting: the result must rebuild, without saving it again.
if (!process.argv.slice(2).length) {
  await input.uploadFile(path.resolve(root, "test/multipage.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1500)); // let the automatic download finish
  const saved = path.join(outDir, "multipage.svg"), savedAt = fs.statSync(saved).mtimeMs;
  const oldSrc = await page.$eval(".card img", (img) => img.src);
  await page.click("#optOutline"); // "Download automatically" is still on
  await page.waitForFunction((src) => (document.querySelector(".card img")?.src ?? src) !== src
    && /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 }, oldSrc);
  await new Promise((r) => setTimeout(r, 1500));
  if (fs.statSync(saved).mtimeMs !== savedAt) throw new Error("a rebuild after an option change must not save the file again");
  if ((await page.$$eval(".card", (els) => els.length)) !== 1) throw new Error("a rebuild must replace the result card");
  await page.$eval("#optAuto", (e) => { e.checked = false; });
  const svg = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  fs.writeFileSync(path.join(outDir, "multipage-outlines.svg"), svg);
  const rects = (/<g id="page-outlines"[^>]*>(.*?)<\/g>/.exec(svg)?.[1].match(/<rect\b/g) || []).length;
  if (rects !== 3) throw new Error(`expected 3 page outlines in multipage.pdf, found ${rects}`);
  console.log("page outlines: ok (3), rebuilt after the option change, not saved again");
  await toLbrn2("multipage-outlines");
  if (!/<Shape Type="Path" CutIndex="31"/.test(fs.readFileSync(path.join(outDir, "multipage-outlines.lbrn2"), "utf8")))
    throw new Error("page outlines should be on T2 (layer 31) in the .lbrn2");

  // Text kept as text: real Text shapes, with their style.
  await page.click("#optOutline");
  await page.$eval("#optText", (e) => { e.checked = false; e.dispatchEvent(new Event("change")); });
  for (const p of ["test/fonts.pdf", "test/pdf2svg-demo.pdf"]) {
    await input.uploadFile(path.resolve(root, p));
    await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
    await toLbrn2(path.basename(p, ".pdf") + "-text", { wantText: true });
  }
  const fonts = fs.readFileSync(path.join(outDir, "fonts-text.lbrn2"), "utf8");
  if (!/ Bold="1"/.test(fonts) || !/ Italic="1"/.test(fonts)) throw new Error("fonts-text.lbrn2 should have bold and italic text");
  // text.pdf, every way of storing text, kept editable. A font with no text map once made the SVG
  // unreadable (control characters), and an alpha soft mask stopped the conversion; Type 3 text
  // (letters drawn in the PDF) comes in as shapes, not as a missing font.
  // Six pages: the page picker asks first. Select all of them and convert.
  const allPages = async (file) => {
    await input.uploadFile(path.resolve(root, file));
    await page.waitForFunction(() => document.querySelector("#status .pages") || /Done|failed/.test(document.getElementById("status").textContent), { timeout: 120000 });
    // Switching an option while picking once took the picker away and left the conversion waiting.
    const flipOutline = () => page.$eval("#optOutline", (e) => { e.checked = !e.checked; e.dispatchEvent(new Event("change")); });
    await flipOutline(); await flipOutline();
    if (!await page.$("#status .pages")) throw new Error(`${file}: switching an option took the page picker away`);
    await page.evaluate(() => {
      const button = (re) => [...document.querySelectorAll("#status .pages button")].find((b) => re.test(b.textContent));
      button(/^Select all$/)?.click(); button(/^Convert/)?.click();
    });
    await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 120000 });
    const status = await page.$eval("#status", (e) => e.textContent);
    if (!/^Done: 6 pages/.test(status)) throw new Error(`${file} with text editable should convert all 6 pages: "${status}"`);
  };
  // Another file dropped while the pages are being picked replaces the file, and doesn't wait for
  // the pick for good.
  await input.uploadFile(path.resolve(root, "test/text.pdf"));
  await page.waitForFunction(() => document.querySelector("#status .pages"), { timeout: 60000 });
  await input.uploadFile(path.resolve(root, "test/fonts.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 })
    .catch(() => { throw new Error("a file dropped while picking pages never converted"); });
  await allPages("test/text.pdf");
  const textWarn = await page.$eval(".card", (c) => c.querySelector(".warn")?.textContent ?? "");
  if (/Type3/.test(textWarn)) throw new Error(`Type 3 fonts should be outlined, not named as missing: "${textWarn}"`);
  // Switching page outlines redoes only that: the pages aren't read or cut again.
  {
    const outlined = () => page.$eval(".card img", async (img) => (await fetch(img.src).then((r) => r.text())).includes("id=\"page-outlines\""));
    const before = await outlined();
    await page.evaluate(() => {
      window.__statuses = [];
      new MutationObserver(() => window.__statuses.push(document.getElementById("status").textContent))
        .observe(document.getElementById("status"), { childList: true, characterData: true, subtree: true });
    });
    await page.$eval("#optOutline", (e) => { e.checked = !e.checked; e.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => window.__statuses.some((s) => /^Done/.test(s)), { timeout: 120000 });
    const redone = (await page.evaluate(() => window.__statuses)).filter((s) => /reading|cutting/i.test(s));
    if (redone.length) throw new Error(`switching page outlines read or cut the pages again: "${redone[0]}"`);
    if (await outlined() === before) throw new Error("switching page outlines didn't change the result");
    await page.$eval("#optOutline", (e) => { e.checked = !e.checked; e.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 120000 });
  }
  await toLbrn2("text-text", { wantText: true });
  // Font names CSS can't read unquoted ("Font Awesome 6 Free Solid") keep their name, not the page's font.
  const textProject = fs.readFileSync(path.join(outDir, "text-text.lbrn2"), "utf8");
  if (/Font="system-ui/.test(textProject)) throw new Error("text.pdf: a Text names system-ui (the page's font) instead of the PDF's font");
  if (!/Font="Font Awesome 6 Free Solid,/.test(textProject)) throw new Error("text.pdf: the icon font should keep its name");
  // The same file signed in Acrobat: the signature's drawing (nested drawings) comes in with its text.
  await allPages("test/text-signed.pdf");
  await toLbrn2("text-signed-text", { wantText: true });
  if (!/Str="[^"]*John Smith/.test(fs.readFileSync(path.join(outDir, "text-signed-text.lbrn2"), "utf8"))) throw new Error("the signature's text (John Smith) should come in as text");
  console.log("text.pdf: converts with text editable; Type 3 text outlined; the signed copy keeps the signature's text");

  // Fonts that aren't installed: a warning on the card, and no automatic download. fonts.pdf's
  // three display fonts aren't installed on a normal Windows machine; its standard fonts are.
  await page.$eval("#optAuto", (e) => { e.checked = true; });
  const savedFonts = path.join(outDir, "fonts.svg"), fontsAt = fs.statSync(savedFonts).mtimeMs;
  await input.uploadFile(path.resolve(root, "test/fonts.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1500));
  const warn = await page.$eval(".card", (c) => c.querySelector(".warn")?.textContent ?? "");
  for (const f of ["Monoton", "Pirata One", "UnifrakturMaguntia"]) if (!warn.includes(f)) throw new Error(`missing-font warning should name ${f}: "${warn}"`);
  if (/Arial|Times New Roman|Courier New/.test(warn)) throw new Error(`installed fonts named as missing: "${warn}"`);
  if (await page.$eval("#optAuto", (e) => e.checked)) throw new Error("a warning should switch Download automatically off");
  if (!/switched off/.test(await page.$eval("#status", (e) => e.textContent))) throw new Error("the status should say Download automatically was switched off");
  if (fs.statSync(savedFonts).mtimeMs !== fontsAt) throw new Error("a result with warnings must not be saved automatically");
  // Click a warning link (or tick a box) and wait for the rebuilt result.
  const rebuilt = async (act) => {
    const src = await page.$eval(".card img", (img) => img.src);
    await act();
    // A new preview, not just none: while the card is rebuilt, the status can still say Done.
    await page.waitForFunction((s) => { const img = document.querySelector(".card img");
      return img && img.src !== s && /Done|failed/.test(document.getElementById("status").textContent); }, { timeout: 60000 }, src);
    return page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  };
  // "Outline just these fonts": the three display fonts become shapes, the rest stays text.
  const mixed = await rebuilt(() => page.$eval(".card .warn a", (a) => a.click()));
  if (!(await page.$eval("#optMissing", (e) => e.checked))) throw new Error("the first warning link should turn on Outline missing fonts");
  if (await page.$(".card .warn")) throw new Error("no warning expected once the missing fonts are outlined");
  const note = await page.$eval(".card .note", (e) => e.textContent).catch(() => "");
  if (!/Monoton/.test(note)) throw new Error(`a note should say which fonts were outlined: "${note}"`);
  const families = new Set([...mixed.matchAll(/font-family="([^"]*)"/g)].map((m) => m[1]));
  if (["Monoton", "Pirata One", "UnifrakturMaguntia"].some((f) => families.has(f))) throw new Error(`missing fonts still used as text: ${[...families]}`);
  if (!families.has("Arial") || !families.has("Times New Roman")) throw new Error(`installed fonts should stay text: ${[...families]}`);
  const outlinedPaths = (mixed.match(/<path\b/g) || []).length;
  if (outlinedPaths < 3) throw new Error(`expected the outlined text as paths, found ${outlinedPaths}`);
  fs.writeFileSync(path.join(outDir, "fonts-missing-outlined.svg"), mixed);
  await toLbrn2("fonts-missing-outlined", { wantText: true });
  // Switched off again, the warning returns; its second link outlines all text.
  await rebuilt(() => page.click("#optMissing"));
  if (!(await page.$(".card .warn"))) throw new Error("the warning should return with Outline missing fonts off");
  await rebuilt(() => page.$$eval(".card .warn a", (a) => a[1].click()));
  if (!(await page.$eval("#optText", (e) => e.checked))) throw new Error("the second warning link should turn on Convert text to outlines");
  if (await page.$(".card .warn")) throw new Error("no warning expected with text as outlines");
  console.log(`missing fonts: warned (${warn.replace(/^⚠ /, "").slice(0, 70)}…), not saved; outlining just them keeps ${families.size} text fonts; both links work`);

  // Project layers: order like the PDF, and text and images on chosen layers. features.pdf's black
  // text and lines (C00) are painted over its light grey panels (C08), so C00 must come later.
  const lb = (name) => fs.readFileSync(path.join(outDir, name + ".lbrn2"), "utf8");
  const priorities = (x) => Object.fromEntries([...x.matchAll(/<CutSetting type="\w+">\s*<index Value="(\d+)"\/>\s*<name Value="\w+"\/>\s*<priority Value="(\d+)"\/>/g)].map((m) => [+m[1], +m[2]]));
  const editable = async (on) => { if ((await page.$eval("#optText", (e) => !e.checked)) !== on) await rebuilt(() => page.click("#optText")); };
  await page.$eval("#optAuto", (e) => { e.checked = false; });
  await page.$eval("#optMissing", (e) => { e.checked = false; });
  await input.uploadFile(path.resolve(root, "test/features.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  await editable(true);
  await toLbrn2("features-ordered", { wantText: true, opts: { orderLayers: true } });
  const pr = priorities(lb("features-ordered"));
  if (!(pr[0] > pr[8])) throw new Error(`black text layer C00 should be above the panels' C08: ${JSON.stringify(pr)}`);
  await toLbrn2("features-layers", { wantText: true, opts: { textLayer: 5, vectorLayer: 9, imageLayer: 7 } });
  const fl = lb("features-layers");
  if (/<Shape Type="Text" CutIndex="(?!5")/.test(fl)) throw new Error("all text should be on C05");
  // Lines and shapes on C09; the only other vector shapes are text drawn as shapes (text layer) and
  // image masks (tool layer T1, 30).
  const stray = [...fl.matchAll(/<Shape Type="(?!Text"|Bitmap"|Group")(\w+)" CutIndex="(\d+)"/g)].filter((m) => !["9", "5", "30"].includes(m[2]));
  if (stray.length) throw new Error(`all lines and shapes should be on C09: ${stray.length} on ${[...new Set(stray.map((m) => m[2]))]}`);
  if (!/<Shape Type="(?!Text"|Bitmap"|Group")\w+" CutIndex="9"/.test(fl)) throw new Error("no shapes on C09");
  if (/<Shape Type="Bitmap" CutIndex="(?!7")/.test(fl)) throw new Error("all images should be on C07");
  await editable(false); // text as shapes: glyph paths go to the text layer too
  await toLbrn2("features-layers-outlined", { opts: { textLayer: 5 } });
  const glyphs = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()).then((s) => (s.match(/class="glyph"/g) || []).length));
  const onText = (lb("features-layers-outlined").match(/<Shape Type="Path" CutIndex="5"/g) || []).length;
  if (!glyphs || onText < glyphs) throw new Error(`${glyphs} glyph paths, only ${onText} on the text layer`);
  console.log(`layers: C00 (priority ${pr[0]}) above C08 (${pr[8]}); text on C05, vectors on C09, images on C07; ${glyphs} glyph paths on the text layer`);

  // Remove duplicates (page 2, box 17): the green line drawn 3 times comes in once. Off, every copy
  // is kept.
  const copies = (svg) => {
    const n = new Map();
    for (const [tag] of svg.matchAll(/<path\b[^>]*>/g)) { const k = tag.replace(/ id="[^"]*"/, ""); n.set(k, (n.get(k) ?? 0) + 1); }
    return { opaque: [...n.values()].reduce((a, c) => a + c - 1, 0) };
  };
  const dedupedSvg = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  fs.writeFileSync(path.join(outDir, "features-deduped.svg"), dedupedSvg);
  const deduped = copies(dedupedSvg);
  const dupNote = await page.$$eval(".card .note", (n) => n.map((e) => e.textContent).find((t) => /duplicate/.test(t)) ?? "");
  const allCopies = copies(await rebuilt(() => page.click("#optDups")));
  if (deduped.opaque) throw new Error(`Remove duplicates ON: copies should go: ${JSON.stringify(deduped)}`);
  if (allCopies.opaque < 2) throw new Error(`Remove duplicates OFF: the green line's 3 copies should stay: ${JSON.stringify(allCopies)}`);
  if (!/Removed \d+ duplicate/.test(dupNote)) throw new Error("Remove duplicates ON: the result should say how many copies went");
  console.log(`duplicates: ${allCopies.opaque} copies removed (${dupNote.slice(0, 40)}…)`);
  await rebuilt(() => page.click("#optDups"));

  // Outline thick lines: lines 0.2 mm or wider become fills; 0.5 pt (0.18 mm) lines stay lines.
  const widths = (s) => [...s.matchAll(/stroke-width="([^"]*)"/g)].map((m) => parseFloat(m[1]));
  const before = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  const thick = await rebuilt(() => page.click("#optStrokes"));
  const left = widths(thick);
  if (left.some((w) => w * 25.4 / 72 >= 0.2)) throw new Error(`lines 0.2 mm or wider should be outlined, found widths ${left}`);
  if (!left.length) throw new Error("thin lines should stay lines");
  if ((thick.match(/<path\b/g) || []).length < (before.match(/<path\b/g) || []).length) throw new Error("outlining lost paths");
  fs.writeFileSync(path.join(outDir, "features-strokes.svg"), thick);
  await toLbrn2("features-strokes");
  console.log(`thick lines: ${widths(before).length - left.length} outlined, ${left.length} thin lines kept`);
  await rebuilt(() => page.click("#optStrokes"));

  // Knockout: the red square under the see-through blue one, and fills under text, get holes. With
  // text editable too, the cuts are carried over from the drawing with text as shapes.
  // Shapes and images cut (not letters: with text as shapes they are cut too, editable text isn't).
  const evenodd = (s) => [...s.matchAll(/<path\b[^>]*>/g)].filter((m) => /fill-rule="evenodd"/.test(m[0]) && !/class="glyph"/.test(m[0])).length;
  const cutGlyphs = (s) => [...s.matchAll(/<path class="glyph"[^>]*>/g)].filter((m) => /fill-rule="evenodd"/.test(m[0])).length;
  const plain = evenodd(await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text())));
  const cutOutlined = await rebuilt(() => page.click("#optKnockout"));
  await editable(true);
  const cutText = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  const fallback = await page.$$eval(".card .note", (n) => n.map((e) => e.textContent).find((t) => /couldn't be cut/.test(t)));
  if (fallback) throw new Error("knockout with editable text shouldn't need a fallback note: " + fallback);
  if (!(evenodd(cutOutlined) > plain && evenodd(cutText) > plain)) throw new Error(`knockout should cut shapes: ${plain} -> ${evenodd(cutOutlined)} (outlined), ${evenodd(cutText)} (editable)`);
  if (evenodd(cutText) !== evenodd(cutOutlined)) throw new Error(`editable text should get the same cuts: ${evenodd(cutText)} vs ${evenodd(cutOutlined)}`);
  fs.writeFileSync(path.join(outDir, "features-knockout.svg"), cutText);
  await toLbrn2("features-knockout", { wantText: true });
  if (!cutGlyphs(cutOutlined)) throw new Error("knockout should cut letters (text as shapes) hidden under later shapes");
  console.log(`knockout: ${evenodd(cutText) - plain} shapes cut, the same with text editable; ${cutGlyphs(cutOutlined)} hidden letters cut when outlined`);
  await rebuilt(() => page.click("#optKnockout"));

  // Reflow (page 3, text editable): ON keeps one x per line, so the letter-spaced heading becomes
  // one position; OFF keeps every letter's x. Columns stay separate pieces either way.
  const tspan = (s, re) => [...s.matchAll(/<tspan\b[^>]*\sx="([^"]*)"[^>]*>([^<]*)<\/tspan>/g)].filter((m) => re.test(m[2]))
    .map((m) => ({ xs: m[1].trim().split(/[\s,]+/).length, text: m[2] }));
  const flowed = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  // Text effects (page 3, text editable): invisible text is dropped; text drawn as an outline, and
  // "fill and outline" text, become shapes (glyph-marked) instead of solid text.
  if (/Searchable hidden words/.test(flowed)) throw new Error("invisible text should be dropped from editable text");
  if (/>(Outline only|Fill \+ outline)</.test(flowed)) throw new Error("outlined text should become shapes, not text");
  const strokedGlyphs = (flowed.match(/<path class="glyph"[^>]*stroke="#0000ff"/g) || []).length;
  if (!strokedGlyphs) throw new Error("outline-only text should be kept as outlined shapes");
  console.log(`text effects: invisible text dropped; outline-only and fill-and-outline text drawn as shapes (${strokedGlyphs} outlined)`);
  const heading = tspan(flowed, /^SPACED OUT$/);
  if (heading.length !== 1 || heading[0].xs !== 1) throw new Error(`Reflow ON: "SPACED OUT" should be one tspan with one x: ${JSON.stringify(heading)}`);
  if (tspan(flowed, /Coaster.*4\.50/).length) throw new Error("Reflow ON: table columns should stay separate pieces");
  // The project follows the same positions: ON one Text for the heading, OFF one per letter.
  const strs = (name) => [...lb(name).matchAll(/<Shape Type="Text"[^>]* Str="([^"]*)"/g)].map((m) => m[1]);
  await toLbrn2("features-reflow-on", { wantText: true });
  if (!strs("features-reflow-on").includes("SPACED OUT")) throw new Error("Reflow ON: the project should have SPACED OUT as one Text");
  if (!strs("features-reflow-on").includes("Turned 20")) throw new Error("Reflow ON: the turned line should be one Text, not pieces split by rounding in its baseline");
  const exact = await rebuilt(() => page.click("#optReflow"));
  const kept = tspan(exact, /^SPACED OUT$/);
  if (kept.length !== 1 || kept[0].xs !== 10) throw new Error(`Reflow OFF: "SPACED OUT" should keep 10 x positions: ${JSON.stringify(kept)}`);
  await toLbrn2("features-reflow-off", { wantText: true });
  const offStrs = strs("features-reflow-off");
  if (offStrs.includes("SPACED OUT") || !["S", "P", "A", "C", "E", "D", "O", "U", "T"].every((ch) => offStrs.includes(ch)))
    throw new Error("Reflow OFF: the project should have the heading as one Text per letter");
  await rebuilt(() => page.click("#optReflow"));
  console.log("reflow: ON gives the letter-spaced heading one x, joins the turned line, keeps the columns apart; OFF keeps every letter's x, in the SVG and the project");
}

// Languages: ?lang= picks one; the page, the status and a result come in it, no key shows instead
// of text, and the picker switches language (and the address) without reloading.
{
  const i18n = (lang) => JSON.parse(fs.readFileSync(path.join(site, "i18n", lang + ".json"), "utf8"));
  const en = i18n("en"), de = i18n("de").strings, fr = i18n("fr").strings, nl = i18n("nl").strings;
  const asPattern = (s) => new RegExp("^" + s.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\w+\}/g, ".+") + "$");
  const p = await browser.newPage();
  await p.goto("http://localhost:8765/index.html?lang=de");
  await p.waitForFunction((ready) => document.getElementById("status").textContent === ready, { timeout: 60000 }, de["status.ready"]);
  const seen = await p.evaluate(() => ({ lang: document.documentElement.lang, picker: document.getElementById("language").value,
    drop: document.querySelector("#drop strong").textContent, title: document.title,
    text: [...document.querySelectorAll("main *")].filter((e) => e.getClientRects().length).flatMap((e) => [...e.childNodes])
      .filter((n) => n.nodeType === 3).map((n) => n.data.trim()).filter(Boolean) }));
  if (seen.lang !== "de" || seen.picker !== "de") throw new Error(`?lang=de: html lang ${seen.lang}, picker ${seen.picker}`);
  if (seen.drop !== de["drop.title"] || seen.title !== de["app.title"]) throw new Error(`?lang=de: drop "${seen.drop}", title "${seen.title}"`);
  const keysShown = seen.text.filter((s) => s in en);
  if (keysShown.length) throw new Error(`keys shown instead of text: ${keysShown.join(", ")}`);
  const englishShown = seen.text.filter((s) => Object.values(en).includes(s) && !Object.values(de).includes(s));
  if (englishShown.length) throw new Error(`English shown in German: ${englishShown.join(" | ")}`);
  await p.$("#file").then((h) => h.uploadFile(path.resolve(root, "test/fonts.pdf")));
  await p.waitForFunction(() => !/…/.test(document.getElementById("status").textContent) && document.querySelector(".card"), { timeout: 120000 });
  const done = await p.$eval("#status", (e) => e.textContent);
  if (![de["status.done"].one, de["status.done"].other].some((s) => asPattern(s).test(done))) throw new Error(`German status after converting: "${done}"`);
  await p.select("#language", "fr");
  await p.waitForFunction((t) => document.querySelector("#drop strong").textContent === t, { timeout: 10000 }, fr["drop.title"]);
  if (!/[?&]lang=fr\b/.test(p.url())) throw new Error(`picking French should put ?lang=fr in the address: ${p.url()}`);
  await p.close();
  // Inside LightBurn: its own title and options panel, translated too.
  const lbp = await browser.newPage();
  await lbp.setUserAgent((await browser.userAgent()) + " QtWebEngine/6.11.2");
  await lbp.goto("http://localhost:8765/index.html?lang=nl");
  await lbp.waitForFunction((ready) => document.getElementById("status").textContent === ready, { timeout: 60000 }, nl["status.ready"]);
  const lbSeen = await lbp.evaluate(() => ({ title: document.getElementById("title").textContent, editable: document.querySelector("#optEditable + span").textContent }));
  if (lbSeen.title !== nl["app.titleLightBurn"] || lbSeen.editable !== nl["lb.editable"]) throw new Error(`?lang=nl inside LightBurn: ${JSON.stringify(lbSeen)}`);
  await lbp.close();
  console.log(`languages: German page and result ("${done.slice(0, 40)}"), switched to French in place, Dutch inside LightBurn`);
}
await new Promise((r) => setTimeout(r, 1500));
await browser.close();
server.close();
