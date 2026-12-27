// Run locally with Node and Playwright. No listener, remote control or upload.
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const target = new URL(process.argv[2]);
if (
  !["localhost", "127.0.0.1"].includes(target.hostname) ||
  !/^https?:$/.test(target.protocol) ||
  target.username ||
  target.password ||
  target.search ||
  target.hash
)
  throw Error("Use a loopback URL without credentials, query or hash.");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const context = await browser.newContext({
    serviceWorkers: "block",
    acceptDownloads: false,
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  let requests = 0,
    errors = 0;
  page.on("pageerror", () => errors++);
  await context.route("**/*", (route) => {
    const req = route.request();
    if (new URL(req.url()).origin !== target.origin || !["GET", "HEAD"].includes(req.method()))
      return route.abort();
    requests++;
    return route.continue();
  });
  await context.routeWebSocket("**/*", (socket) => socket.close());
  const start = performance.now();
  const response = await page.goto(target.href, { waitUntil: "load", timeout: 20000 });
  const ms = Math.round(performance.now() - start);
  if (!response || new URL(page.url()).origin !== target.origin)
    throw Error("Only same-origin captures are supported");
  const contentType = response.headers()["content-type"] || "";
  if (!/html|json|text\/plain/i.test(contentType)) throw Error("Expected HTML, JSON or plain text");
  const raw = await response.body();
  const html = /html/i.test(contentType);
  if (html) await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
  const screenshot = html
    ? (await page.screenshot({ type: "jpeg", quality: 72, timeout: 5000 })).toString("base64")
    : undefined;
  const dom = html
    ? await page.evaluate(() => ({
        images: document.images.length,
        scripts: document.scripts.length,
        missingAlt: document.querySelectorAll("img:not([alt])").length,
        links: document.links.length,
        forms: document.forms.length,
        styles: document.styleSheets.length,
      }))
    : undefined;
  const output = {
    version: 1,
    url: target.href,
    status: response.status(),
    contentType,
    ms,
    bytes: raw.length,
    limited: raw.length > 65536,
    body: raw.subarray(0, 65536).toString(),
    requests,
    errors,
    dom,
    screenshot,
  };
  const file = "wing-capture-" + Date.now() + ".json";
  await writeFile(file, JSON.stringify(output), { mode: 0o600, flag: "wx" });
  console.log("Open in WingOS:", file, "This private file contains page data. Delete it after use.");
} finally {
  await browser.close();
}
