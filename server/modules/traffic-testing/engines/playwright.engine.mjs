/**
 * Real Isolated Playwright Virtual Browser Traffic Engine.
 * Each virtual browser session gets its own isolated BrowserContext (independent cookies,
 * localStorage, sessionStorage, viewport, emulated device profile, cache setting).
 * NO stealth mechanisms, NO bot-bypass tricks, NO proxy rotation, NO fake visitor claims.
 */
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { DEVICE_PROFILES } from "../validators/traffic.schema.mjs";
import { shouldAllowTrafficSubrequest } from "../security/target-verifier.mjs";
import { attachTrafficCollector } from "./cdp.collector.mjs";
import { local } from "../../../db.mjs";

export async function launchTrafficBrowser() {
  const { chromium } = await import("playwright");
  const remoteWs = process.env.BROWSER_WS_ENDPOINT?.trim() || "";
  if (remoteWs) {
    return { browser: await chromium.connectOverCDP(remoteWs), engine: "playwright-remote-cdp", version: "remote" };
  }
  const bundled = chromium.executablePath();
  const useLinuxSandboxDisable = process.platform === "linux" && Boolean(process.env.CONTAINER || process.env.RENDER);
  const baseArgs = useLinuxSandboxDisable ? ["--no-sandbox", "--disable-dev-shm-usage"] : [];

  if (bundled && existsSync(bundled)) {
    const browser = await chromium.launch({ headless: true, args: baseArgs });
    return { browser, engine: "playwright-chromium", version: browser.version() };
  }
  const chromePaths = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  if (chromePaths.some((p) => existsSync(p))) {
    const browser = await chromium.launch({ headless: true, channel: "chrome", args: baseArgs });
    return { browser, engine: "playwright-chrome", version: browser.version() };
  }
  const edgePaths = [
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  if (edgePaths.some((p) => existsSync(p))) {
    const browser = await chromium.launch({ headless: true, channel: "msedge", args: baseArgs });
    return { browser, engine: "playwright-edge", version: browser.version() };
  }
  throw Error("No Chromium/Chrome/Edge browser found for Playwright Traffic Engine.");
}

async function executeJourneyStep(page, step, targetOrigin) {
  const t = step.timeoutMs || 8000;
  switch (step.type) {
    case "open":
    case "navigate": {
      const dest = step.target.startsWith("http") ? new URL(step.target) : new URL(step.target || "/", targetOrigin);
      if (dest.origin.toLowerCase() !== targetOrigin.toLowerCase()) {
        throw Error(`Journey navigation blocked outside verified origin (${dest.origin}).`);
      }
      await page.goto(dest.href, { waitUntil: "domcontentloaded", timeout: t });
      return 1;
    }
    case "wait": {
      if (step.target) await page.waitForSelector(step.target, { timeout: t });
      else await page.waitForTimeout(Math.min(5000, Number(step.value) || 800));
      return 0;
    }
    case "scroll": {
      const px = Math.max(100, Math.min(4000, Number(step.value) || 600));
      await page.evaluate((y) => window.scrollBy({ top: y, behavior: "instant" }), px);
      await page.waitForTimeout(250);
      return 0;
    }
    case "click": {
      if (!step.target) throw Error("Click step requires a CSS selector target.");
      await page.locator(step.target).first().click({ timeout: t });
      await page.waitForTimeout(300);
      return 0;
    }
    case "search": {
      if (!step.target) throw Error("Search step requires an input CSS selector target.");
      await page.locator(step.target).first().fill(step.value || "test", { timeout: t });
      await page.locator(step.target).first().press("Enter");
      await page.waitForTimeout(400);
      return 0;
    }
    case "assertText": {
      if (!step.value) throw Error("assertText step requires expected text.");
      const bodyText = await page.textContent("body", { timeout: t });
      if (!String(bodyText || "").includes(step.value)) {
        throw Error(`Expected text "${step.value}" not visible on page.`);
      }
      return 0;
    }
    default:
      return 0;
  }
}

/**
 * Runs one isolated virtual browser session inside the shared Browser instance.
 */
export async function runVirtualBrowserSession({
  browser,
  targetUrl,
  targetOrigin,
  deviceProfile = "desktop",
  cacheEnabled = false,
  allowThirdParty = false,
  navigationTimeoutMs = 15000,
  journey = [],
  captureScreenshot = false,
  signal = null,
}) {
  const sessionId = randomUUID().slice(0, 8);
  const profile = DEVICE_PROFILES[deviceProfile] || DEVICE_PROFILES.desktop;
  const startedAt = Date.now();
  let context = null;
  let collector = null;
  let navigations = 0;
  let ok = false;
  let error = "";
  let screenshotBase64 = null;
  let contextIsolated = false;

  try {
    if (signal?.aborted) throw Error("Cancelled before session start.");

    context = await browser.newContext({
      viewport: profile.viewport,
      isMobile: profile.isMobile,
      hasTouch: profile.hasTouch,
      deviceScaleFactor: profile.deviceScaleFactor,
      userAgent: profile.userAgent,
      ignoreHTTPSErrors: false,
    });

    const page = await context.newPage();
    page.setDefaultTimeout(navigationTimeoutMs);

    // Enforce SSRF, origin, and third-party guardrails on every browser request.
    await context.route("**/*", (route) => {
      const check = shouldAllowTrafficSubrequest(route.request().url(), targetOrigin, {
        allowThirdParty,
        allowLoopback: local,
      });
      if (!check.allow) return route.abort("blockedbyclient");
      if (!cacheEnabled) {
        return route.continue({
          headers: { ...route.request().headers(), "cache-control": "no-cache" },
        });
      }
      return route.continue();
    });

    collector = await attachTrafficCollector(context, page);

    if (signal?.aborted) throw Error("Cancelled.");
    const navStart = performance.now();
    const res = await page.goto(targetUrl, {
      waitUntil: "load",
      timeout: navigationTimeoutMs,
    }).catch(async (err) => {
      if (/timeout/i.test(err.message || "") && !signal?.aborted) {
        return page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: Math.min(10000, navigationTimeoutMs) });
      }
      throw err;
    });
    const navDurationMs = Math.round(performance.now() - navStart);
    const mainStatus = res?.status() || 0;
    navigations += 1;

    // Verify independent context isolation by stamping a unique session marker.
    const marker = await page.evaluate((sid) => {
      try {
        const existed = Boolean(sessionStorage.getItem("__wingos_iso"));
        sessionStorage.setItem("__wingos_iso", sid);
        return { existed, jsAlive: true, title: document.title || "" };
      } catch {
        return { existed: false, jsAlive: true, title: document.title || "" };
      }
    }, sessionId);
    contextIsolated = !marker.existed;

    // Execute approved user journey steps if configured.
    if (journey?.length) {
      for (const step of journey) {
        if (signal?.aborted) throw Error("Cancelled during journey.");
        navigations += await executeJourneyStep(page, step, targetOrigin);
      }
    }

    const perf = await collector.readFrontendPerf();
    const snap = collector.getSnapshot();

    if (captureScreenshot && !signal?.aborted) {
      const buf = await page.screenshot({ type: "jpeg", quality: 60, timeout: 6000 }).catch(() => null);
      if (buf) screenshotBase64 = `data:image/jpeg;base64,${buf.toString("base64")}`;
    }

    ok = mainStatus >= 200 && mainStatus < 400;
    if (!ok) error = `Main document returned HTTP ${mainStatus}`;

    return {
      sessionId,
      deviceProfile: profile.id,
      emulatedDevice: true,
      contextIsolated,
      ok,
      status: mainStatus,
      error,
      navigations,
      loadDurationMs: perf.loadDurationMs || navDurationMs,
      navWallMs: navDurationMs,
      perf,
      networkCount: snap.network.length,
      failedRequests: snap.network.filter((r) => r.failed || r.status >= 400).length,
      transferredBytes: snap.network.reduce((s, r) => s + (r.transferSize || 0), 0),
      network: snap.network.slice(0, 60),
      consoleEvents: snap.consoleEvents.slice(0, 25),
      screenshotBase64,
      startedAt,
      endedAt: Date.now(),
    };
  } catch (err) {
    const snap = collector?.getSnapshot() || { network: [], consoleEvents: [] };
    return {
      sessionId,
      deviceProfile: profile.id,
      emulatedDevice: true,
      contextIsolated,
      ok: false,
      status: 0,
      error: err?.message || "Browser session failed",
      navigations,
      loadDurationMs: null,
      navWallMs: Date.now() - startedAt,
      perf: null,
      networkCount: snap.network.length,
      failedRequests: snap.network.filter((r) => r.failed || r.status >= 400).length,
      transferredBytes: snap.network.reduce((s, r) => s + (r.transferSize || 0), 0),
      network: snap.network.slice(0, 60),
      consoleEvents: snap.consoleEvents.slice(0, 25),
      screenshotBase64: null,
      startedAt,
      endedAt: Date.now(),
    };
  } finally {
    await collector?.dispose().catch(() => {});
    await context?.close().catch(() => {});
  }
}
