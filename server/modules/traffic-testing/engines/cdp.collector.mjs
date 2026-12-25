/**
 * Lightweight per-session CDP + Playwright collector for real Virtual Browser Traffic Testing.
 * Redacts Authorization, Cookie, and token headers automatically.
 */
import { scrub } from "../../../inspect-utils.mjs";

const REDACTED_RE = /^(authorization|cookie|set-cookie|proxy-authorization|x-api-key|x-auth-token|x-wingos-key)$/i;

function classifyType(rawType = "", urlStr = "") {
  const t = String(rawType || "").toLowerCase();
  if (t === "websocket") return "WebSocket";
  if (t === "fetch" || t === "xhr") return "Fetch/XHR";
  if (t === "document") return "Document";
  if (t === "stylesheet") return "CSS";
  if (t === "script") return "JavaScript";
  if (t === "image") return "Images";
  if (t === "font") return "Fonts";
  if (t === "media") return "Media";
  if (/\.(js|mjs)(\?|$)/i.test(urlStr)) return "JavaScript";
  if (/\.css(\?|$)/i.test(urlStr)) return "CSS";
  if (/\.(png|jpe?g|webp|gif|svg|avif|ico)(\?|$)/i.test(urlStr)) return "Images";
  if (/\.(woff2?|ttf|otf)(\?|$)/i.test(urlStr)) return "Fonts";
  return "Other";
}

function redactHeaders(obj = {}) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    out[k] = REDACTED_RE.test(k) ? "[redacted]" : scrub(String(v)).slice(0, 180);
  }
  return out;
}

export async function attachTrafficCollector(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable").catch(() => {});

  const networkMap = new Map();
  const network = [];
  const consoleEvents = [];
  const originStart = { ts: null };

  const relMs = (ts) => {
    if (originStart.ts === null && typeof ts === "number") originStart.ts = ts;
    return originStart.ts === null ? 0 : Math.max(0, Math.round((ts - originStart.ts) * 1000));
  };

  cdp.on("Network.requestWillBeSent", (ev) => {
    const row = {
      id: ev.requestId,
      url: scrub(ev.request.url).slice(0, 320),
      method: ev.request.method || "GET",
      resourceType: classifyType(ev.type, ev.request.url),
      status: 0,
      startOffsetMs: relMs(ev.timestamp),
      durationMs: null,
      transferSize: 0,
      fromCache: false,
      failed: false,
      failureReason: "",
      redirect: Boolean(ev.redirectResponse),
      requestHeaders: redactHeaders(ev.request.headers),
      tsStart: ev.timestamp,
    };
    networkMap.set(ev.requestId, row);
    if (network.length < 200) network.push(row);
  });

  cdp.on("Network.responseReceived", (ev) => {
    const row = networkMap.get(ev.requestId);
    if (!row) return;
    row.status = ev.response.status || 0;
    row.resourceType = classifyType(ev.type || row.resourceType, ev.response.url);
    row.fromCache = Boolean(ev.response.fromDiskCache || ev.response.fromPrefetchCache || ev.response.fromServiceWorker);
  });

  cdp.on("Network.loadingFinished", (ev) => {
    const row = networkMap.get(ev.requestId);
    if (!row) return;
    row.transferSize = Math.max(0, Math.round(ev.encodedDataLength || 0));
    row.durationMs = typeof ev.timestamp === "number" && typeof row.tsStart === "number"
      ? Math.max(0, Math.round((ev.timestamp - row.tsStart) * 1000))
      : null;
  });

  cdp.on("Network.loadingFailed", (ev) => {
    const row = networkMap.get(ev.requestId);
    if (!row) return;
    row.failed = true;
    row.failureReason = ev.blockedReason || ev.errorText || "failed";
  });

  page.on("console", (msg) => {
    if (consoleEvents.length >= 60) return;
    const t = msg.type();
    const loc = msg.location() || {};
    consoleEvents.push({
      level: t === "warning" ? "warn" : t === "error" ? "error" : t === "debug" ? "debug" : "info",
      message: scrub(msg.text()).slice(0, 400),
      url: scrub(loc.url || "").slice(0, 220),
      line: typeof loc.lineNumber === "number" ? loc.lineNumber + 1 : null,
      timestamp: Date.now(),
    });
  });

  page.on("pageerror", (err) => {
    if (consoleEvents.length >= 60) return;
    consoleEvents.push({
      level: "error",
      message: scrub(err.message || "Uncaught JS error").slice(0, 400),
      stack: scrub(err.stack || "").slice(0, 600),
      timestamp: Date.now(),
    });
  });

  await page.addInitScript(() => {
    window.__wtPerf = { fcp: null, lcp: null, cls: 0, longTasks: [] };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.name === "first-contentful-paint") window.__wtPerf.fcp = Math.round(e.startTime);
        }
      }).observe({ type: "paint", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        const es = list.getEntries();
        if (es.length) window.__wtPerf.lcp = Math.round(es[es.length - 1].startTime);
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (!e.hadRecentInput) window.__wtPerf.cls += e.value || 0;
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          window.__wtPerf.longTasks.push(Math.round(e.duration));
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {}
  });

  return {
    getSnapshot: () => ({
      network: network.map(({ tsStart, ...rest }) => rest),
      consoleEvents,
    }),
    readFrontendPerf: async () => {
      try {
        return await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0];
          const p = window.__wtPerf || {};
          return {
            ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
            domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
            loadDurationMs: nav ? Math.round(nav.loadEventEnd) : null,
            fcpMs: p.fcp ?? null,
            lcpMs: p.lcp ?? null,
            cls: Math.round((p.cls || 0) * 1000) / 1000,
            longTaskCount: (p.longTasks || []).length,
            inpMs: null,
            jsExecuted: true,
          };
        });
      } catch {
        return { ttfbMs: null, domContentLoadedMs: null, loadDurationMs: null, fcpMs: null, lcpMs: null, cls: null, longTaskCount: 0, inpMs: null, jsExecuted: false };
      }
    },
    dispose: async () => {
      await cdp.detach().catch(() => {});
    },
  };
}
