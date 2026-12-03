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
for (const p of pdfs) {
  await input.uploadFile(path.resolve(root, p));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  console.log("status:", await page.$eval("#status", (e) => e.textContent));
  console.log("card:", await page.$eval(".card", (e) => e.innerText.replace(/\n/g, " | ")));
  // A new drop must replace the previous results, not add to them.
  const cards = await page.$$eval(".card", (els) => els.length);
  if (cards !== 1) throw new Error(`expected 1 result card after converting ${p}, found ${cards}`);
}

// Page outlines: one rectangle per page, added after cropping so none is cut away.
if (!process.argv.slice(2).length) {
  await page.click("#optOutline");
  await page.$eval("#optAuto", (e) => { e.checked = false; });
  await input.uploadFile(path.resolve(root, "test/multipage.pdf"));
  await page.waitForFunction(() => /Done|failed/.test(document.getElementById("status").textContent), { timeout: 60000 });
  const svg = await page.$eval(".card img", (img) => fetch(img.src).then((r) => r.text()));
  fs.writeFileSync(path.join(outDir, "multipage-outlines.svg"), svg);
  const rects = (/<g id="page-outlines"[^>]*>(.*?)<\/g>/.exec(svg)?.[1].match(/<rect\b/g) || []).length;
  if (rects !== 3) throw new Error(`expected 3 page outlines in multipage.pdf, found ${rects}`);
  console.log("page outlines: ok (3)");
}
await new Promise((r) => setTimeout(r, 1500));
await browser.close();
server.close();
