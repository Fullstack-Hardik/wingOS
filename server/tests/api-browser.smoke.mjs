// Run against a local production build with API_URL=http://127.0.0.1:4000.
// The test service only listens on loopback and uses synthetic session and GitHub data.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { chromium } from "playwright";
import assert from "node:assert/strict";
let revision = "a";
let base = "http://127.0.0.1:4000";
let service = createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path != "/blocked") res.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:3000");
  if (path === "/" || path === "/blocked") {
    res.setHeader("content-type", "text/html");
    res.end(
      '<title>Fixture</title><h1>Real page</h1><script>document.querySelector("h1").textContent="Rendered site"</script>',
    );
    return;
  }

  res.setHeader("content-type", "application/json");
  res.end(
    JSON.stringify(
      {
        "/api/session": { active: true, user: { id: "test" } },
        "/api/projects": {
          user: { id: "test", name: "Demo" },
          projects: [
            { id: "demo", name: "Shop", url: base + "/", repo: "user/sample" },
            { id: "other", name: "Other", url: base + "/" },
          ],
        },
        "/api/github/revision": { repo: "user/sample", commit: revision },
        "/api/github/tree": { repo: "user/sample", commit: revision, files: [{ path: "server.js", size: 10 }] },
        "/api/github/repo": {
          repo: "user/sample",
          commit: revision,
          files: 1,
          available: 1,
          routes: [{ path: "/items" + revision, method: "GET", file: "server.js" }],
          notes: [],
          packages: [],
          imports: [],
        },
        "/api/ai/repair": { output: "## Analysis\n\n|Test|Count|\n|---|---|\n|Rows|2|" },
        "/data": [
          { name: "one", score: 8 },
          { name: "two", score: 4 },
        ],
      }[path] || { monitors: [], reports: [], agents: [], history: [], items: [] },
    ),
  );
}).listen(4000, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }).catch((error) => {
  service.close();
  throw error;
});
const ctx = await browser.newContext({ viewport: { width: 1400, height: 840 } });
await ctx.addCookies([{ name: "session", value: "fixture", url: "http://127.0.0.1:3000" }]);
const p = await ctx.newPage();
p.setDefaultTimeout(5500);
let errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
const open = async (id) => {
  await p.goto("http://127.0.0.1:3000/workspace?project=" + id);
  await p.getByLabel("API Testing", { exact: true }).first().click();
};
const click = (t) => p.getByText(t, { exact: true }).first().click();
const send = async (path) => {
  await p.getByLabel("Request URL").fill(base + path);
  await p.locator("form button[type=submit]").first().click();
};
try {
  await p.goto("http://127.0.0.1:3000/workspace?project=demo");
  await p.locator(".overviewActions").waitFor();
  assert.equal(await p.getByText("Website health").count(),0);
  for (const width of [1400,390]) {
    await p.setViewportSize({width,height:840});
    await p.getByTitle("Project information").click();
    const box=await p.locator(".basicDetails").boundingBox();
    console.log("details",box);
    assert.ok(box.x>=0 && box.x+box.width<=width);
    await p.locator(".basicDetails").getByText("Close").click();
    await p.locator(".wingNextToggle").click();
    const q=p.getByLabel("Ask Wing AI");
    await q.fill("Review this project");
    await p.getByLabel("Send question").click();
    await p.locator(".projectAiDialog td").first().waitFor();
    console.log("panel",await p.locator(".projectAiDialog").boundingBox());
    await p.getByLabel("New chat",{exact:true}).click();
    await p.keyboard.press("Escape");
  }
  assert.deepEqual(errors,[]);
  console.log("overview ok");
  await p.setViewportSize({ width: 1400, height: 840 });
  await open("demo");
  await p.getByText("/itemsa", { exact: false }).first().waitFor();
  revision = "b";
  await p.getByLabel("Sync repository").click();
  await p.getByText("/itemsb", { exact: false }).first().waitFor();
  console.log("sync ok");
  await send("/");
  await click("Fixture");
  await p.locator(".labResult").getByText("Body",{exact:true}).click();
  await click("Preview");
  const h = () => p.frameLocator(".labPreviewFrame").locator("h1");
  await h().getByText("Real page").waitFor();
  await click("Load website");
  await h().getByText("Rendered site").waitFor();
  console.log("preview ok", await p.locator(".labPreviewFrame").boundingBox());
  await send("/data");
  await p.locator(".labResult").getByText("application/json", {exact:false}).first().waitFor();
  await p.locator(".labResult").getByText("Body",{exact:true}).click();
  await p.getByLabel("Visualize").selectOption("Table");
  await p.locator(".labViewport td").first().waitFor();
  await p.getByLabel("Visualize").selectOption("Line chart");
  await p.locator(".recharts-line").waitFor();
  console.log("graph ok");
  await p.locator(".labDesk .wingNextToggle").click();
  await p.getByLabel("Ask Wing AI").fill("Explain result");
  await p.getByLabel("Send question").click();
  await p.locator(".projectAiDialog td").first().waitFor();
  assert.ok((await p.locator(".projectAiDialog").boundingBox()).height >= 830);
  await p.mouse.click(50, 70);
  await p.locator(".projectAiDialog").waitFor({ state: "hidden" });
  console.log("AI UI ok");
  await send("/blocked");
  await click("Browser could not read the local response");
  await click("Preview local page");
  await p.frameLocator("iframe").getByText("Rendered site").waitFor();
  const dir = await mkdtemp(join(tmpdir(), "wing-test-"));
  try {
    const script = fileURLToPath(new URL("../../client/public/wing-local.mjs", import.meta.url));
    await promisify(execFile)(process.execPath, [script, base + "/blocked"], { cwd: dir });
    await p.getByLabel("Open local capture").setInputFiles(join(dir, (await readdir(dir))[0]));
    await p.getByAltText("Local Chromium screenshot").waitFor();
    console.log("Playwright import ok");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  await click("History");
  await p.locator(".histItem").first().waitFor();
  assert.equal(await p.locator(".histItem").count(), 3);
  console.log("CORS branch ok");
  await p.reload();
  await p.locator('button[aria-label="API Testing"]').click();
  await click("History");
  assert.equal(await p.locator(".histItem").count(), 3);
  await open("other");
  await click("History");
  assert.equal(await p.locator(".histItem").count(), 0);
  console.log("isolation ok");
  await p.setViewportSize({ width: 390, height: 844 });
  await send("/");
  await click("Fixture");
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  assert.ok((await p.locator(".apiLeftRail > aside").boundingBox()).x < 10);
  assert.deepEqual(errors, []);
} catch (e) {
  console.log(e.message, (await p.locator("body").innerText()).slice(-1300));
  process.exitCode = 1;
} finally {
  await browser.close();
  service.closeAllConnections();
  service.close();
}
