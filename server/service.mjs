// Render runs both npm commands from server/. Keep standalone API development intact.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
// Keep downloaded browser binaries in the deployed application, not a build-only home cache.
if (process.env.RENDER && !process.env.PLAYWRIGHT_BROWSERS_PATH) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(rootDir, ".wingos-browsers");
}

if (process.argv[2] === "build") {
  if (process.env.RENDER) {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const clientDir = resolve(root, "client");
    // Render's rootDir is server/, so its own `npm install` skips client workspace packages.
    // Install the full root workspace before building client/ so all dependencies exist.
    execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--no-audit", "--no-fund"], {
      cwd: root,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
      },
    });
    if (process.env.PLAYWRIGHT_INSTALL_BROWSER !== "false" && !process.env.BROWSER_WS_ENDPOINT?.trim()) {
      execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["exec", "--workspace=server", "--", "playwright", "install", "chromium"], {
        cwd: root, stdio: "inherit", env: process.env,
      });
      // Verify the same binary used by the inspector, not just its download.
      const { chromium } = await import("playwright");
      const browser = await chromium.launch({ executablePath: chromium.executablePath(), headless: true });
      try {
        const page = await browser.newPage();
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Network.enable");
        console.log("[capture] Chromium CDP ready", browser.version());
      } finally {
        await browser.close();
      }
    }
    const clientNextBin = resolve(clientDir, "node_modules/next/dist/bin/next");
    const rootNextBin = resolve(root, "node_modules/next/dist/bin/next");
    const nextBin = existsSync(clientNextBin) ? clientNextBin : rootNextBin;
    execFileSync(process.execPath, [nextBin, "build", "--webpack"], {
      cwd: clientDir,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: "production",
        RENDER: "true",
        API_URL: "http://127.0.0.1:4001",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    });
  }
} else if (process.env.RENDER) {
  process.env.BACKEND_PORT = "4001";
  await import("./start-all.mjs");
} else {
  await import("./index.mjs");
}
