import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const root = "dist";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".mp3": "audio/mpeg", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml", ".map": "application/json", ".woff2": "font/woff2", ".wav": "audio/wav", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = join(root, normalize(p).replace(/^(\.\.(\/|\\))+/, ""));
    let data;
    try { data = await readFile(file); } catch { data = await readFile(join(root, "index.html")); }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(4891, r));
const base = "http://localhost:4891";
const browser = await chromium.launch();

// 1) Pre-hydration click, JS blocked: the GET form must still carry the choice.
const c1 = await browser.newContext();
const p1 = await c1.newPage();
await p1.route("**/*", (r) => (r.request().resourceType() === "script" ? r.abort() : r.continue()));
await p1.goto(base + "/");
await p1.click('[data-example-action="__demo__"]');
await p1.waitForURL(/example=__demo__/, { timeout: 5000 });
console.log("PASS 1 pre-hydration no-JS click lands on", p1.url());
await c1.close();

// 2) Arriving with ?example=__demo__, JS on: consumed exactly once, example starts.
const c2 = await browser.newContext();
const p2 = await c2.newPage();
await p2.goto(base + "/?example=__demo__");
await p2.waitForSelector("form.panel-foot", { state: "detached", timeout: 30000 });
const u2 = p2.url();
if (u2.includes("example=")) throw new Error("param not consumed: " + u2);
console.log("PASS 2 queued demo replay started, url now", u2);
await c2.close();

// 3) Post-hydration click: runs on-page, never navigates.
const c3 = await browser.newContext();
const p3 = await c3.newPage();
await p3.goto(base + "/");
await p3.waitForSelector("form.panel-foot");
await p3.click('[data-example-action="__demo__"]');
await p3.waitForSelector("form.panel-foot", { state: "detached", timeout: 30000 });
await p3.waitForTimeout(1500);
if (p3.url().includes("example=")) throw new Error("post-hydration click navigated: " + p3.url());
console.log("PASS 3 post-hydration demo click stays on", p3.url());
await c3.close();

// 4) Queued sample chip via URL with an encoded path value.
const c4 = await browser.newContext();
const p4 = await c4.newPage();
await p4.goto(base + "/?example=" + encodeURIComponent("/audio/sample-electrodoodle.mp3"));
await p4.waitForSelector("form.panel-foot", { state: "detached", timeout: 30000 });
console.log("PASS 4 queued sample replay started, url now", p4.url());
await c4.close();

await browser.close();
server.close();
process.exit(0);
