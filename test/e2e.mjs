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
await page.goto("http://localhost:8765/index.html");
await page.waitForFunction(() => /Ready/.test(document.getElementById("status").textContent), { timeout: 60000 });
console.log("converter loaded");
if (await page.$eval("#optAuto", (e) => e.checked)) throw new Error("Download automatically should be off by default in a normal browser");
await page.$eval("#optAuto", (e) => { e.checked = true; }); // save every SVG to test/out/

const pdfs = process.argv.slice(2).length ? process.argv.slice(2) : ["test/features.pdf", "test/multipage.pdf", "test/fonts.pdf", "test/clipped-images.pdf", "public/demo/pdf2svg-demo.pdf"];
const input = await page.$("#file");

// The card's SVG as a native project (test/out/<name>.lbrn2), with a few sanity checks.
async function toLbrn2(name, { wantText = false } = {}) {
  const res = await page.$eval(".card img", async (img) => {
    const svg = await fetch(img.src).then((r) => r.text());
    const text = window.__toLbrn2(svg);
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const bad = doc.querySelector("parsererror");
    const count = (sel) => doc.querySelectorAll(sel).length;
    return { text, error: bad && bad.textContent, shapes: count("Shape"), texts: count('Shape[Type="Text"]'),
      bitmaps: count('Shape[Type="Bitmap"]'), masks: count("Shape[MaskID]"), images: (svg.match(/<image\s/g) || []).length };
  });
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

// Page outlines: one rectangle per page, added after cropping so none is cut away.
// Switched on after converting: the result must rebuild, without saving it again.
if (!process.argv.slice(2).length) {
  await input.uploadFile(path.resolve(root, "test/multipage.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1500)); // let the automatic download finish
  const saved = path.join(outDir, "multipage.svg"), savedAt = fs.statSync(saved).mtimeMs;
  const oldSrc = await page.$eval(".card img", (img) => img.src);
  await page.click("#optOutline"); // "Download automatically" is still on
  await page.waitForFunction((src) => document.querySelector(".card img")?.src !== src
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
  for (const p of ["test/fonts.pdf", "public/demo/pdf2svg-demo.pdf"]) {
    await input.uploadFile(path.resolve(root, p));
    await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
    await toLbrn2(path.basename(p, ".pdf") + "-text", { wantText: true });
  }
  const fonts = fs.readFileSync(path.join(outDir, "fonts-text.lbrn2"), "utf8");
  if (!/ Bold="1"/.test(fonts) || !/ Italic="1"/.test(fonts)) throw new Error("fonts-text.lbrn2 should have bold and italic text");
}
await new Promise((r) => setTimeout(r, 1500));
await browser.close();
server.close();
