import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { local } from "./db.mjs";
import { validateOutboundUrl } from "./net-guard.mjs";

const env = process.env;
const IDLE_TTL_MS = 5 * 60 * 1000;
const MAX_SESSIONS = local ? 2 : 3;

function getStore() {
  if (!globalThis.wingBrowserSessions) {
    globalThis.wingBrowserSessions = new Map();
  }
  return globalThis.wingBrowserSessions;
}

function resolveRemoteEndpoint() {
  return env.BROWSER_WS_ENDPOINT?.trim() || "";
}

async function detectLocalChrome() {
  try {
    const { chromium } = await import("playwright");
    const bundled = chromium.executablePath();
    if (bundled && existsSync(bundled)) return { mode: "local-playwright", channel: undefined };
    const chromeCandidates = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ];
    const chromePath = chromeCandidates.find((p) => existsSync(p));
    if (chromePath) {
      return { mode: "local-chrome", executablePath: chromePath };
    }
    const edgeCandidates = [
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    ];
    if (edgeCandidates.some((p) => existsSync(p))) {
      return { mode: "local-edge", channel: "msedge" };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getBrowserEngineStatus() {
  const remote = resolveRemoteEndpoint();
  if (remote) {
    return {
      available: true,
      mode: env.BROWSER_WS_ENDPOINT ? "remote-ws" : env.BROWSER_API_PROVIDER || "browserless",
      label: "Remote Chromium configured (connection not yet verified)",
    };
  }
  const detected = await detectLocalChrome();
  if (detected) {
    return {
      available: true,
      mode: detected.mode,
      label:
        detected.mode === "local-chrome"
          ? "Local Google Chrome (Playwright)"
          : detected.mode === "local-edge"
            ? "Local Microsoft Edge (Playwright)"
            : "Local Playwright Chromium",
    };
  }
  return {
    available: false,
    mode: "unavailable",
    label: "Browser worker unavailable; HTTP checks remain available",
  };
}

async function destroySession(id) {
  const store = getStore();
  const s = store.get(id);
  if (!s) return;
  store.delete(id);
  clearTimeout(s.timer);
  try {
    await s.context?.close();
  } catch {}
  try {
    await s.browser?.close();
  } catch {}
}

function touchSession(s) {
  s.lastActive = Date.now();
  clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    destroySession(s.id).catch(() => {});
  }, IDLE_TTL_MS);
  if (s.timer.unref) s.timer.unref();
}

function attachListeners(s, tab) {
  const { page } = tab;
  page.on("console", (msg) => {
    if (["error", "warning"].includes(msg.type())) {
      s.console.push({
        kind: msg.type(),
        message: String(msg.text() || "").slice(0, 300),
        time: Date.now(),
      });
      if (s.console.length > 80) s.console.shift();
    }
  });
  page.on("pageerror", (err) => {
    s.console.push({
      kind: "error",
      message: String(err.message || "Uncaught page error").slice(0, 300),
      time: Date.now(),
    });
    if (s.console.length > 80) s.console.shift();
  });
  page.on("response", (res) => {
    s.network.push({
      method: res.request().method(),
      url: String(res.url() || "").split("?")[0].slice(0, 220),
      status: res.status(),
      type: res.request().resourceType(),
      time: Date.now(),
    });
    if (s.network.length > 150) s.network.shift();
  });
}

async function createTab(s, initialUrl) {
  const page = await s.context.newPage();
  page.setDefaultTimeout(15000);
  const tab = { id: randomUUID().slice(0, 8), page };
  attachListeners(s, tab);
  // Protect hosted browser sessions against internal metadata / private IP navigation.
  if (!local) {
    await page.route("**/*", async (route) => {
      try {
        const reqUrl = route.request().url();
        if (reqUrl.startsWith("http://") || reqUrl.startsWith("https://")) {
          await validateOutboundUrl(reqUrl, { allowLoopback: false });
        }
        return route.continue();
      } catch {
        return route.abort();
      }
    });
  }
  s.tabs.push(tab);
  s.activeTabId = tab.id;
  if (initialUrl) {
    const safe = await validateOutboundUrl(initialUrl, { allowLoopback: local });
    await page.goto(safe.href, { waitUntil: "domcontentloaded", timeout: 18000 }).catch(() => {});
  }
  return tab;
}

function getActiveTab(s) {
  return s.tabs.find((t) => t.id === s.activeTabId) || s.tabs[0];
}

export async function getSessionMeta(s) {
  const tabs = await Promise.all(
    s.tabs.map(async (t) => ({
      id: t.id,
      url: t.page.isClosed() ? "about:blank" : t.page.url(),
      title: t.page.isClosed()
        ? "Closed"
        : await t.page.title().catch(() => "Loading…"),
      active: t.id === s.activeTabId,
    })),
  );
  const active = tabs.find((t) => t.active) || tabs[0];
  return {
    sessionId: s.id,
    mode: s.mode,
    viewport: s.viewport,
    url: active?.url || "about:blank",
    title: active?.title || "WingOS Browser",
    tabs,
    console: s.console.slice(-25),
    network: s.network.slice(-40),
  };
}

export async function startBrowserSession(ownerId, initialUrl, width = 1280, height = 720) {
  const store = getStore();
  // Clean up expired sessions first.
  for (const [id, existing] of store.entries()) {
    if (Date.now() - existing.lastActive > IDLE_TTL_MS) {
      await destroySession(id);
    }
  }
  // Reuse existing session for the same owner if alive.
  for (const existing of store.values()) {
    if (existing.ownerId === ownerId) {
      touchSession(existing);
      if (initialUrl) {
        const safe = await validateOutboundUrl(initialUrl, { allowLoopback: local });
        const tab = getActiveTab(existing);
        if (tab) {
          await tab.page
            .goto(safe.href, { waitUntil: "domcontentloaded", timeout: 18000 })
            .catch(() => {});
        }
      }
      return getSessionMeta(existing);
    }
  }
  if (store.size >= MAX_SESSIONS) {
    throw Error("Maximum active browser sessions reached. Close an unused session and retry.");
  }

  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw Error("Playwright is not available on this server.");
  }

  const remote = resolveRemoteEndpoint();
  let browser, mode;
  if (remote) {
    browser = await chromium.connectOverCDP(remote, { timeout: 20000 });
    mode = "remote-ws";
  } else {
    const detected = await detectLocalChrome();
    if (!detected) {
      throw Error(
        "Browser worker unavailable. Contact the WingOS administrator.",
      );
    }
    mode = detected.mode;
    browser = await chromium.launch({
      headless: true,
      ...(detected.channel ? { channel: detected.channel } : {}),
      ...(detected.executablePath ? { executablePath: detected.executablePath } : {}),
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu-sandbox",
      ],
    });
  }

  const vw = Math.max(360, Math.min(1920, Math.round(Number(width) || 1280)));
  const vh = Math.max(480, Math.min(1080, Math.round(Number(height) || 720)));
  const context = await browser.newContext({
    viewport: { width: vw, height: vh },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 WingOS/1.0",
  });

  const session = {
    id: randomUUID(),
    ownerId,
    browser,
    context,
    mode,
    viewport: { width: vw, height: vh },
    tabs: [],
    activeTabId: "",
    console: [],
    network: [],
    lastActive: Date.now(),
    timer: null,
  };
  store.set(session.id, session);
  touchSession(session);

  try {
    await createTab(session, initialUrl || "https://example.com");
  } catch (err) {
    await destroySession(session.id);
    throw err;
  }

  return getSessionMeta(session);
}

function requireSession(ownerId, sessionId) {
  const s = getStore().get(sessionId);
  if (!s || s.ownerId !== ownerId) {
    throw Error("Browser session expired or not found.");
  }
  touchSession(s);
  return s;
}

export async function runBrowserAction(ownerId, sessionId, action) {
  const s = requireSession(ownerId, sessionId);
  let tab = getActiveTab(s);
  const { type } = action || {};

  if (type === "newTab") {
    tab = await createTab(s, action.url || "https://example.com");
  } else if (type === "switchTab") {
    if (s.tabs.some((t) => t.id === action.tabId)) s.activeTabId = action.tabId;
  } else if (type === "closeTab") {
    if (s.tabs.length > 1) {
      const idx = s.tabs.findIndex((t) => t.id === action.tabId);
      if (idx !== -1) {
        const [removed] = s.tabs.splice(idx, 1);
        await removed.page.close().catch(() => {});
        if (s.activeTabId === removed.id) {
          s.activeTabId = s.tabs[Math.max(0, idx - 1)].id;
        }
      }
    }
  } else if (tab && !tab.page.isClosed()) {
    const page = tab.page;
    switch (type) {
      case "navigate": {
        const safe = await validateOutboundUrl(action.url, { allowLoopback: local });
        await page
          .goto(safe.href, { waitUntil: "domcontentloaded", timeout: 18000 })
          .catch(() => {});
        break;
      }
      case "back":
        await page.goBack({ waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
        break;
      case "forward":
        await page.goForward({ waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
        break;
      case "reload":
        await page.reload({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
        break;
      case "click": {
        const x = Math.max(0, Math.min(s.viewport.width, Number(action.x) || 0));
        const y = Math.max(0, Math.min(s.viewport.height, Number(action.y) || 0));
        await page.mouse.click(x, y);
        await page.waitForTimeout(180);
        break;
      }
      case "dblclick": {
        const x = Math.max(0, Math.min(s.viewport.width, Number(action.x) || 0));
        const y = Math.max(0, Math.min(s.viewport.height, Number(action.y) || 0));
        await page.mouse.dblclick(x, y);
        await page.waitForTimeout(180);
        break;
      }
      case "scroll": {
        const dx = Math.max(-2000, Math.min(2000, Number(action.deltaX) || 0));
        const dy = Math.max(-2000, Math.min(2000, Number(action.deltaY) || 0));
        await page.mouse.wheel(dx, dy);
        await page.waitForTimeout(120);
        break;
      }
      case "type": {
        const text = String(action.text || "").slice(0, 500);
        if (text) await page.keyboard.type(text, { delay: 12 });
        break;
      }
      case "key": {
        const allowedKeys = new Set([
          "Enter",
          "Backspace",
          "Delete",
          "Tab",
          "Escape",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "Home",
          "End",
          "PageUp",
          "PageDown",
          "Space",
          "Control+a",
          "Control+c",
          "Control+v",
        ]);
        if (allowedKeys.has(action.key)) {
          await page.keyboard.press(action.key);
          await page.waitForTimeout(150);
        }
        break;
      }
      case "resize": {
        const width = Math.max(360, Math.min(1920, Math.round(Number(action.width) || 1280)));
        const height = Math.max(480, Math.min(1080, Math.round(Number(action.height) || 720)));
        s.viewport = { width, height };
        for (const t of s.tabs) {
          await t.page.setViewportSize(s.viewport).catch(() => {});
        }
        break;
      }
      case "clearLogs": {
        s.console = [];
        s.network = [];
        break;
      }
      default:
        break;
    }
  }

  return getSessionMeta(s);
}

export async function captureBrowserFrame(ownerId, sessionId) {
  const s = requireSession(ownerId, sessionId);
  const tab = getActiveTab(s);
  if (!tab || tab.page.isClosed()) {
    throw Error("No active browser tab.");
  }
  const buffer = await tab.page.screenshot({
    type: "jpeg",
    quality: 74,
    animations: "disabled",
    timeout: 10000,
  });
  return { buffer, url: tab.page.url(), title: await tab.page.title().catch(() => "") };
}

export async function closeBrowserSession(ownerId, sessionId) {
  const s = getStore().get(sessionId);
  if (!s || s.ownerId !== ownerId) return false;
  await destroySession(sessionId);
  return true;
}
