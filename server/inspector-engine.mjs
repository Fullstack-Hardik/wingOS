import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { local } from "./db.mjs";
import { validateOutboundUrl, isPrivateOrReservedIP, isLoopbackHost } from "./net-guard.mjs";
import { scrub } from "./inspect-utils.mjs";

const require = createRequire(import.meta.url);

// Bounded concurrency queue so heavy Playwright inspections never exhaust server RAM.
let activeInspections = 0;
const MAX_CONCURRENT_INSPECTIONS = local ? 2 : 1;
const REDACTED_HEADER_RE = /^(authorization|cookie|set-cookie|proxy-authorization|x-api-key|x-auth-token|x-wingos-key)$/i;

function sanitizeHeaders(headersObj = {}) {
  const out = {};
  for (const [k, v] of Object.entries(headersObj || {})) {
    const key = String(k).trim();
    if (!key) continue;
    out[key] = REDACTED_HEADER_RE.test(key) ? "[redacted]" : scrub(String(v)).slice(0, 300);
  }
  return out;
}

function classifyResourceType(rawType = "", urlStr = "") {
  const t = String(rawType || "").toLowerCase();
  if (t === "websocket") return "WebSocket";
  if (t === "manifest") return "Manifest";
  if (t === "wasm" || /\.wasm(\?|$)/i.test(urlStr)) return "Wasm";
  if (t === "fetch" || t === "xhr") return "Fetch/XHR";
  if (t === "document") return "Document";
  if (t === "stylesheet") return "CSS";
  if (t === "script") return "JavaScript";
  if (t === "image") return "Images";
  if (t === "font") return "Fonts";
  if (t === "media") return "Media";
  if (/\.(js|mjs|cjs)(\?|$)/i.test(urlStr)) return "JavaScript";
  if (/\.css(\?|$)/i.test(urlStr)) return "CSS";
  if (/\.(png|jpe?g|gif|webp|avif|svg|ico)(\?|$)/i.test(urlStr)) return "Images";
  if (/\.(woff2?|ttf|otf|eot)(\?|$)/i.test(urlStr)) return "Fonts";
  return "Other";
}

function loadAxeSource() {
  try {
    const axePath = require.resolve("axe-core/axe.min.js");
    return readFileSync(axePath, "utf8");
  } catch {
    return "";
  }
}

async function launchInspectorBrowser(light) {
  const remoteWs = process.env.BROWSER_WS_ENDPOINT?.trim() || "";
  const { chromium } = await import("playwright");
  if (remoteWs) {
    return { browser: await chromium.connectOverCDP(remoteWs), mode: "remote-cdp" };
  }
  if (light) {
    const browser=await chromium.launch({headless:true,timeout:10000,args:[
      "--disable-dev-shm-usage","--disable-gpu","--renderer-process-limit=1","--js-flags=--max-old-space-size=72"
    ]});
    return {browser, mode:"headless-shell"};
  }
  const chromeCandidates = [
    chromium.executablePath(),
    process.env.CHROME_PATH?.trim(),
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  let launchError;
  for (const executablePath of new Set(chromeCandidates.filter(p => p && existsSync(p)))) {
    try {
      const browser = await chromium.launch({ headless: true, executablePath, timeout: 12000,
        args: ["--disable-dev-shm-usage"] });
      return { browser, mode: executablePath === chromium.executablePath() ? "local-playwright" : "local-chrome" };
    } catch (err) { launchError ??= err; }
  }
  try {
    return { browser: await chromium.launch({ headless: true, timeout: 12000 }), mode: "headless-shell" };
  } catch (err) { launchError ??= err; }
  const edgeCandidates = [
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  if (edgeCandidates.some((p) => existsSync(p))) {
    return {
      browser: await chromium.launch({ headless: true, channel: "msedge", args: ["--no-sandbox"] }),
      mode: "local-edge",
    };
  }
  throw launchError;
}

function isUrlBlockedForSubrequest(urlStr, allowLoopback) {
  try {
    const u = new URL(urlStr);
    if (!["http:", "https:", "ws:", "wss:", "data:", "blob:"].includes(u.protocol)) return true;
    if (["data:", "blob:"].includes(u.protocol)) return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "metadata.google.internal" || host.endsWith(".internal")) return true;
    if (isLoopbackHost(host)) return !allowLoopback;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) {
      return isPrivateOrReservedIP(host);
    }
    return false;
  } catch {
    return true;
  }
}

export function getInspectionQueueStatus() {
  return { active: activeInspections, maxConcurrent: MAX_CONCURRENT_INSPECTIONS };
}

/**
 * Real server-side Chrome DevTools Protocol + Playwright + axe-core website inspector.
 * Collects DOM tree, styles, network waterfall with timing phases, console events,
 * application resources (redacted), lab performance metrics, unused JS/CSS estimates,
 * responsive viewport check, and accessibility violations.
 */
export async function runDeepWebsiteInspection(rawUrl, options = {}) {
  const { onStage = null } = options || {};
  const viewport = options.device === "mobile" ? { width: 390, height: 844 } : options.device === "tablet" ? { width: 768, height: 1024 } : options.device === "laptop" ? { width: 1024, height: 768 } : { width: 1440, height: 900 };
  const safeUrl = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  if (activeInspections >= MAX_CONCURRENT_INSPECTIONS) {
    throw Error("Browser worker is busy. Wait for the current inspection to finish and retry.");
  }
  activeInspections++;
  onStage?.("Connecting to browser worker");

  let browser = null;
  let context = null;
  const startedAt = Date.now();
  const networkMap = new Map();
  const networkList = [];
  let dropped = 0;
  let stage = "launch";
  const snapshot = () => networkList.map(({tsStart,tsResponse,...row}) => row);
  const consoleEvents = [];
  const redirects = [];
  const responseBodyPromises = [];
  const REDACTED_BODY_RE = /"(password|secret|token|accessToken|refreshToken|apiKey|authorization|cookie)"\s*:\s*"[^"]*"/gi;

  function parseQueryParams(urlStr) {
    try {
      const u = new URL(urlStr);
      const out = [];
      for (const [k, v] of u.searchParams.entries()) {
        out.push({
          key: k.slice(0, 60),
          value: /^(token|key|secret|password|auth|code|session)$/i.test(k) ? "[redacted]" : scrub(v).slice(0, 120),
        });
      }
      return out.slice(0, 30);
    } catch {
      return [];
    }
  }

  try {
    const limit = process.constrainedMemory?.() || 0;
    const light = options.devtools && !process.env.BROWSER_WS_ENDPOINT?.trim() &&
      (limit ? limit <= 1024*1024**2 : Boolean(process.env.RENDER));
    const launched = await launchInspectorBrowser(light);
    browser = launched.browser;
    stage = "context";
    context = await browser.newContext({
      viewport,
      isMobile: options.device === "mobile", hasTouch: options.device === "mobile",
      ignoreHTTPSErrors: false,
      serviceWorkers: "block",
    });

    // Block private/metadata IPs on sub-requests too (SSRF protection).
    await context.route("**/*", async (route) => {
      if (light && route.request().resourceType()==="script" && new URL(reqUrl).origin!==safeUrl.origin) return route.abort("blockedbyclient");
      if (light && ["media","image","font"].includes(route.request().resourceType())) return route.abort("blockedbyclient");
      const reqUrl = route.request().url();
      if (isUrlBlockedForSubrequest(reqUrl, local)) {
        return route.abort("blockedbyclient");
      }
      if (/^https?:/i.test(reqUrl)) {
        try { await validateOutboundUrl(reqUrl,{allowLoopback:local}); } catch { return route.abort("blockedbyclient"); }
      }
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(20000);

    // Attach Chrome DevTools Protocol session for real timings, WS, JS/CSS coverage.
    stage = "protocol";
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable",options.devtools ? {maxTotalBufferSize:1048576,maxResourceBufferSize:65536} : {});
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: Boolean(options.disableCache) });
    const profiles = { fast4g: { offline:false, latency:60, downloadThroughput:500000, uploadThroughput:375000 }, slow4g:{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750}, offline:{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0} };
    if (profiles[options.throttle]) await cdp.send("Network.emulateNetworkConditions", profiles[options.throttle]);
    await cdp.send("Page.enable");
    if (!options.devtools) {
    await cdp.send("DOM.enable").catch(() => {});
    await cdp.send("CSS.enable").catch(() => {});
    await cdp.send("Profiler.enable").catch(() => {});
    await cdp.send("Profiler.startPreciseCoverage", { callCount: false, detailed: false }).catch(() => {});
    await cdp.send("CSS.startRuleUsageTracking").catch(() => {});

    }
    // Install real PerformanceObserver hooks before document scripts execute.
    await page.addInitScript(() => {
      window.__wingPerf = { lcp: null, cls: 0, fcp: null, longTasks: [], errors: [] };
      try {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          if (entries.length) {
            const last = entries[entries.length - 1];
            window.__wingPerf.lcp = {
              value: Math.round(last.startTime),
              element: last.element ? last.element.tagName.toLowerCase() + (last.element.id ? "#" + last.element.id : "") : "",
              url: last.url || "",
              size: last.size || 0,
            };
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {}
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__wingPerf.cls += entry.value || 0;
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.name === "first-contentful-paint") {
              window.__wingPerf.fcp = Math.round(entry.startTime);
            }
          }
        }).observe({ type: "paint", buffered: true });
      } catch {}
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__wingPerf.longTasks.push({
              startTime: Math.round(entry.startTime),
              duration: Math.round(entry.duration),
              name: entry.name || "self",
            });
          }
        }).observe({ type: "longtask", buffered: true });
      } catch {}
      window.addEventListener("unhandledrejection", (ev) => {
        window.__wingPerf.errors.push({
          kind: "rejection",
          message: String(ev.reason?.message || ev.reason || "Unhandled promise rejection"),
          stack: String(ev.reason?.stack || "").slice(0, 800),
        });
      });
    });

    const firstTimestampRef = { value: null };
    const recordStartOffset = (ts) => {
      if (firstTimestampRef.value === null && typeof ts === "number") firstTimestampRef.value = ts;
      return firstTimestampRef.value === null || !Number.isFinite(ts) ? null : Math.max(0, Math.round((ts - firstTimestampRef.value) * 1000));
    };

    cdp.on("Network.requestWillBeSent", (ev) => {
      if (light && ev.type==="Script" && !ev.request.url.startsWith(safeUrl.origin+"/")) return;
      if (light && ["Media","Image","Font"].includes(ev.type)) return;
      if (ev.redirectResponse) {
        const previous=networkMap.get(ev.requestId);
        if(previous){
          previous.status=ev.redirectResponse.status;
          previous.statusText=ev.redirectResponse.statusText;
          previous.responseHeaders=sanitizeHeaders(ev.redirectResponse.headers);
          previous.durationMs=Number.isFinite(ev.timestamp)&&Number.isFinite(previous.tsStart)?Math.max(0,Math.round((ev.timestamp-previous.tsStart)*1000)):null;
          previous.protocol=ev.redirectResponse.protocol||null;
        }
        redirects.push({
          from: scrub(ev.redirectResponse.url).slice(0, 400),
          to: scrub(ev.request.url).slice(0, 400),
          status: ev.redirectResponse.status,
        });
      }
      if (networkList.length >= 300) {
        networkMap.delete(ev.requestId);
        dropped++;
        return;
      }
      const startOffsetMs = recordStartOffset(ev.timestamp);
      const entry = {
        id: ev.requestId+":"+networkList.length,
        name: (() => {
          try {
            const u = new URL(ev.request.url);
            const seg = u.pathname.split("/").filter(Boolean).pop() || "/";
            return seg.slice(0, 64);
          } catch {
            return String(ev.request.url || "").slice(0, 64);
          }
        })(),
        url: scrub(ev.request.url).slice(0, 600),
        method: ev.request.method || "GET",
        resourceType: classifyResourceType(ev.type, ev.request.url),
        rawType: ev.type || "Other",
        status: null,
        mimeType: "",
        startOffsetMs,
        startedDateTime: Number.isFinite(ev.wallTime) ? new Date(ev.wallTime*1000).toISOString() : null,
        durationMs: null,
        transferSize: null,
        resourceSize: null,
        fromCache: null,
        failed: false,
        failureReason: "",
        corsError: false,
        initiator: ev.initiator?.url ? scrub(ev.initiator.url).slice(0, 260)+ (Number.isInteger(ev.initiator.lineNumber)?":"+ (ev.initiator.lineNumber+1):"") : ev.initiator?.stack?.callFrames?.[0]?.url ? scrub(ev.initiator.stack.callFrames[0].url) + ":"+(ev.initiator.stack.callFrames[0].lineNumber+1) : ev.initiator?.type || "",
        requestHeaders: sanitizeHeaders(ev.request.headers),
        responseHeaders: {},
        queryParams: parseQueryParams(ev.request.url),
        postData: ev.request.postData
          ? String(ev.request.postData).slice(0, 4000).replace(REDACTED_BODY_RE, '"$1":"[redacted]"')
          : "",
        responsePreview: "",
        responsePreviewAvailable: false,
        timings: {},
        tsStart: ev.timestamp,
      };
      networkMap.set(ev.requestId, entry);
      if (networkList.length < 300) networkList.push(entry);
    });

    cdp.on("Network.responseReceived", (ev) => {
      const entry = networkMap.get(ev.requestId);
      if (!entry) return;
      entry.tsResponse = ev.timestamp;
      entry.status = entry.revalidatedStatus || ev.response.status || null;
      entry.statusText = ev.response.statusText || "";
      entry.remoteAddress = ev.response.remoteIPAddress || null;
      entry.mimeType = ev.response.mimeType || "";
      entry.resourceType = classifyResourceType(ev.type || entry.rawType, ev.response.url);
      entry.responseHeaders = sanitizeHeaders(ev.response.headers);
      entry.fromCache = Boolean(entry.fromCache || ev.response.fromDiskCache || ev.response.fromPrefetchCache || ev.response.fromServiceWorker);
      entry.cacheKind = ev.response.fromDiskCache?"Disk cache":ev.response.fromPrefetchCache?"Prefetch cache":ev.response.fromServiceWorker?"Service worker":entry.fromCache?"Memory/cache":null;
      entry.protocol = ev.response.protocol || null;
      const tls = ev.response.securityDetails;
      if (tls) entry.tls = { protocol: tls.protocol, cipher: tls.cipher, issuer: scrub(tls.issuer), validFrom: tls.validFrom, validTo: tls.validTo };
      const t = ev.response.timing;
      if (t) {
        const phase=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>=a?Math.round(b-a):null;
        entry.timings = {
          queueingMs:null, dnsMs:phase(t.dnsStart,t.dnsEnd),
          connectMs:phase(t.connectStart,t.connectEnd), sslMs:phase(t.sslStart,t.sslEnd),
          sendMs:phase(t.sendStart,t.sendEnd), ttfbMs:phase(t.sendEnd,t.receiveHeadersEnd), downloadMs:null
        };
      }
      if (entry.status >= 400 && consoleEvents.length < 250) {
        consoleEvents.push({
          kind: "error",
          level: "error",
          source: "network",
          timestamp: Date.now(),
          message: `HTTP ${entry.status} loading ${entry.url}`,
          url: entry.url,
          line: null,
          column: null,
          stack: "",
          argsPreview: [],
        });
      }
    });

    cdp.on("Network.responseReceivedExtraInfo", ev=>{const entry=networkMap.get(ev.requestId);if(entry&&ev.statusCode===304){entry.revalidatedStatus=304;entry.status=304;entry.fromCache=true;entry.cacheKind="Revalidated cache";entry.responseHeaders={...entry.responseHeaders,...sanitizeHeaders(ev.headers)};}});

    cdp.on("Network.requestServedFromCache", ev => { const entry=networkMap.get(ev.requestId); if(entry){entry.fromCache=true;entry.cacheKind="Memory/cache";} });

    cdp.on("Network.dataReceived", (ev) => {
      const entry = networkMap.get(ev.requestId);
      if (!entry) return;
      entry.resourceSize = Math.max(0, (entry.resourceSize || 0) + Math.round(ev.dataLength || 0));
    });

    cdp.on("Network.loadingFinished", (ev) => {
      const entry = networkMap.get(ev.requestId);
      if (!entry) return;
      entry.transferSize = Number.isFinite(ev.encodedDataLength) ? Math.max(0,Math.round(ev.encodedDataLength)) : null;
      const total = typeof ev.timestamp === "number" && typeof entry.tsStart === "number"
        ? Math.max(0, Math.round((ev.timestamp - entry.tsStart) * 1000))
        : null;
      entry.durationMs = total;
      if (total !== null) {
        // Use the actual response event timestamp for the download duration.
        if (Number.isFinite(entry.tsResponse)) entry.timings.downloadMs = Math.max(0,Math.round((ev.timestamp-entry.tsResponse)*1000));
      }
      if (
        !options.devtools && responseBodyPromises.length < 40 &&
        /json|text\/|xml|javascript/i.test(entry.mimeType || "") &&
        entry.transferSize < 262144
      ) {
        responseBodyPromises.push(
          cdp
            .send("Network.getResponseBody", { requestId: ev.requestId })
            .then((bodyRes) => {
              if (!bodyRes?.body) return;
              const raw = bodyRes.base64Encoded
                ? Buffer.from(bodyRes.body, "base64").toString("utf8")
                : bodyRes.body;
              entry.responsePreview = String(raw)
                .slice(0, 12000)
                .replace(REDACTED_BODY_RE, '"$1":"[redacted]"');
              entry.responsePreviewAvailable = true;
            })
            .catch(() => {}),
        );
      }
    });

    cdp.on("Network.loadingFailed", (ev) => {
      const entry = networkMap.get(ev.requestId);
      if (!entry) return;
      entry.failed = true;
      entry.durationMs = Number.isFinite(ev.timestamp)&&Number.isFinite(entry.tsStart)?Math.max(0,Math.round((ev.timestamp-entry.tsStart)*1000)):null;
      entry.failureReason = ev.errorText || ev.blockedReason || "Request failed";
      entry.corsError = /cors|origin|access-control/i.test(`${ev.errorText || ""} ${ev.corsErrorStatus?.corsError || ""}`);
      if (ev.corsErrorStatus?.corsError) {
        entry.failureReason = `CORS: ${ev.corsErrorStatus.corsError}`;
      }
      if (consoleEvents.length < 180) {
        consoleEvents.push({
          kind: "error",
          source: entry.corsError ? "cors" : "network",
          message: `${entry.failureReason} — ${entry.url}`,
          url: entry.url,
          line: null,
          column: null,
          stack: "",
        });
      }
    });

    cdp.on("Network.webSocketCreated", ev => {
      if(networkList.length>=300){ dropped++; return; }
      const entry={id:ev.requestId+":ws",name:"WebSocket",url:scrub(ev.url),method:"GET",resourceType:"WebSocket",rawType:"WebSocket",status:null,startOffsetMs:null,durationMs:null,transferSize:null,resourceSize:null,failed:false,initiator:ev.initiator?.url?scrub(ev.initiator.url):"WebSocket",requestHeaders:{},responseHeaders:{},timings:{}};
      networkMap.set(ev.requestId,entry);networkList.push(entry);
    });
    cdp.on("Network.webSocketWillSendHandshakeRequest",ev=>{const entry=networkMap.get(ev.requestId);if(entry){entry.tsStart=ev.timestamp;entry.startOffsetMs=recordStartOffset(ev.timestamp);entry.startedDateTime=Number.isFinite(ev.wallTime)?new Date(ev.wallTime*1000).toISOString():null;entry.requestHeaders=sanitizeHeaders(ev.request?.headers);}});
    cdp.on("Network.webSocketHandshakeResponseReceived",ev=>{const entry=networkMap.get(ev.requestId);if(entry){entry.status=ev.response.status;entry.statusText=ev.response.statusText;entry.responseHeaders=sanitizeHeaders(ev.response.headers);entry.durationMs=Number.isFinite(entry.tsStart)?Math.max(0,Math.round((ev.timestamp-entry.tsStart)*1000)):null;}});
    cdp.on("Network.webSocketFrameError",ev=>{const entry=networkMap.get(ev.requestId);if(entry){entry.failed=true;entry.failureReason=scrub(ev.errorMessage);}});

    page.on("console", async (msg) => {
      if (consoleEvents.length >= 250) return;
      if (light && msg.text().includes("ERR_BLOCKED_BY_CLIENT")) return;
      const loc = msg.location() || {};
      const type = msg.type();
      const level =
        type === "warning"
          ? "warn"
          : type === "error" || type === "assert"
            ? "error"
            : type === "debug" || type === "trace" || type === "dir"
              ? "verbose"
              : "info";
      const argsPreview = [];
      for (const arg of msg.args().slice(0, 6)) {
        try {
          const val = await arg.jsonValue();
          argsPreview.push(
            typeof val === "object"
              ? JSON.stringify(val).slice(0, 500).replace(REDACTED_BODY_RE, '"$1":"[redacted]"')
              : scrub(String(val)).slice(0, 200),
          );
        } catch {
          argsPreview.push(String(arg).slice(0, 120));
        }
      }
      consoleEvents.push({
        kind: type === "warning" ? "warn" : type === "error" ? "error" : type === "debug" ? "debug" : type === "info" ? "info" : "log",
        level,
        source: "console",
        timestamp: Date.now(),
        message: scrub(msg.text()).slice(0, 1000),
        url: scrub(loc.url || "").slice(0, 400),
        line: typeof loc.lineNumber === "number" ? loc.lineNumber + 1 : null,
        column: typeof loc.columnNumber === "number" ? loc.columnNumber + 1 : null,
        stack: "",
        argsPreview,
      });
    });

    page.on("pageerror", (err) => {
      if (consoleEvents.length >= 250) return;
      consoleEvents.push({
        kind: "exception",
        level: "error",
        source: "runtime",
        timestamp: Date.now(),
        message: scrub(err.message || String(err)).slice(0, 1000),
        url: "",
        line: null,
        column: null,
        stack: scrub(err.stack || "").slice(0, 1600),
        argsPreview: [],
      });
    });

    onStage?.("Opening target website");
    stage = "navigation";
    const navRes = await page.goto(safeUrl.href, { waitUntil: "domcontentloaded", timeout: 18000 });
    await page.waitForLoadState("load", { timeout: 4500 }).catch(() => {});

    onStage?.("Capturing network activity");
    stage = "collection";
    if (options.scroll) {
      // Trigger lazy loads without clicking links, playing media or following infinite feeds.
      for (let step=0;step<4;step++) {
        const moved=await page.evaluate(()=>{
          const before=scrollY;
          window.scrollBy({top:innerHeight,behavior:"instant"});
          return scrollY!==before;
        }).catch(()=>false);
        if(!moved)break;
        await page.waitForTimeout(250);
      }
      await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"})).catch(()=>{});
      await cdp.send("Page.getAppManifest").catch(()=>{});
    }
    await page.waitForTimeout(options.devtools ? 600 : 1500);
    await Promise.allSettled(responseBodyPromises);
    onStage?.("Collecting console messages");

    // Image and DevTools evidence originate in this same isolated browser session.
    // A viewport image is bounded, optional, and never contains a logged-in local browser session.
    let preview = null;
    if (options.capturePreview) {
      const image = await page.screenshot({ type: "jpeg", quality: 52, timeout: 3500, animations: "disabled" }).catch(() => null);
      if (image && image.length <= 500000) preview = { dataUrl: "data:image/jpeg;base64," + image.toString("base64"), width: viewport.width, height: viewport.height, capturedAt: Date.now() };
    }
    stage = "snapshot";
    if (options.devtools) {
      const data = await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const nodes = document.querySelectorAll("*");
        const elements = [];
        for (let i=0;i<Math.min(nodes.length,200);i++) {
          const el=nodes[i];
          let depth=0;
          for(let p=el.parentElement;p && depth<18;p=p.parentElement) depth++;
          elements.push({tag:el.localName,role:el.getAttribute("role")?.slice(0,40),depth,display:getComputedStyle(el).display});
        }
        return {elements,truncated:nodes.length>200,performance:{
          ttfbMs:nav?.responseStart || null,loadEventMs:nav?.loadEventEnd || null
        }};
      });
      return {
        ...data, url:safeUrl.href, finalUrl:page.url(), preview, observedAt:Date.now(),
        partial:light || data.truncated, light,
        network:snapshot().map(({url,method,status,failed,resourceType,durationMs,transferSize,startOffsetMs}) =>
          ({url,method,status,failed,resourceType,durationMs,transferSize,startOffsetMs})),
        console:consoleEvents.slice(-120).map(({level,kind,message,url,line})=>({level:level || kind,message,url,line})),
        dropped:dropped || consoleEvents.length>120
      };
    }
    // Collect JS/CSS unused byte estimates from CDP coverage.
    const jsCoverage = await cdp.send("Profiler.takePreciseCoverage").catch(() => ({ result: [] }));
    const cssUsage = await cdp.send("CSS.stopRuleUsageTracking").catch(() => ({ ruleUsage: [] }));
    await cdp.send("Profiler.stopPreciseCoverage").catch(() => {});

    let jsUnusedBytes = 0;
    let jsTotalBytes = 0;
    const jsCoverageList = [];
    for (const script of jsCoverage?.result || []) {
      let total = 0;
      let used = 0;
      const maxEnd = new Map();
      for (const fn of script.functions || []) {
        for (const r of fn.ranges || []) {
          if (r.endOffset > total) total = r.endOffset;
          if (r.count > 0) {
            for (let key = r.startOffset; key < r.endOffset; key += 100) {
              maxEnd.set(key, true);
            }
          }
        }
      }
      if (total > 0) {
        used = Math.min(total, maxEnd.size * 100);
        const unused = Math.max(0, total - used);
        jsTotalBytes += total;
        jsUnusedBytes += unused;
        if (script.url) {
          jsCoverageList.push({
            url: scrub(script.url).slice(0, 260),
            totalBytes: total,
            unusedBytes: unused,
            unusedPct: Math.round((unused / total) * 100),
          });
        }
      }
    }

    let cssTotalRules = 0;
    let cssUnusedRules = 0;
    for (const r of cssUsage?.ruleUsage || []) {
      cssTotalRules++;
      if (!r.used) cssUnusedRules++;
    }

    // Collect DOM tree, element styles, images/links, storage keys, manifest, SW, and performance data.
    const domAndPerf = await page.evaluate(async () => {
      const MAX_NODES = 200;
      let nodeCount = 0;
      function buildTree(el, depth = 0) {
        if (!el || el.nodeType !== 1 || nodeCount >= MAX_NODES || depth > 7) return null;
        const nodeId = ++nodeCount;
        const rect = el.getBoundingClientRect();
        const cs = window.getComputedStyle(el);
        const attrs = {};
        for (const a of Array.from(el.attributes || []).slice(0, 12)) {
          if (/^(value|password)$/i.test(a.name)) attrs[a.name] = "[redacted]";
          else attrs[a.name] = String(a.value).slice(0, 180);
        }
        const children = [];
        for (const ch of el.children) {
          const built = buildTree(ch, depth + 1);
          if (built) children.push(built);
          if (nodeCount >= MAX_NODES) break;
        }
        return {
          id: `n-${nodeId}`,
          tag: el.tagName.toLowerCase(),
          elId: el.id || "",
          classes: typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 10) : [],
          attrs,
          inlineStyle: el.getAttribute("style") ? el.getAttribute("style").slice(0, 220) : "",
          rect: {
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            top: Math.round(rect.top),
            left: Math.round(rect.left),
          },
          computed: {
            display: cs.display,
            position: cs.position,
            color: cs.color,
            backgroundColor: cs.backgroundColor,
            fontSize: cs.fontSize,
            fontFamily: cs.fontFamily.slice(0, 80),
            margin: cs.margin,
            padding: cs.padding,
            border: cs.border,
            boxSizing: cs.boxSizing,
            overflow: cs.overflow,
            gap: cs.gap,
          },
          textPreview: el.children.length === 0 ? (el.textContent || "").trim().slice(0, 120) : "",
          children,
        };
      }

      const stylesheets = Array.from(document.styleSheets || []).slice(0, 25).map((ss) => {
        let ruleCount = 0;
        let sampleSelectors = [];
        try {
          const rules = Array.from(ss.cssRules || []);
          ruleCount = rules.length;
          sampleSelectors = rules.filter((r) => r.selectorText).slice(0, 8).map((r) => r.selectorText.slice(0, 80));
        } catch {}
        return {
          href: ss.href || "(inline <style>)",
          ruleCount,
          crossOriginRestricted: ruleCount === 0 && Boolean(ss.href && !ss.href.startsWith(location.origin)),
          sampleSelectors,
        };
      });

      const images = Array.from(document.querySelectorAll("img")).slice(0, 80).map((img) => {
        const rect = img.getBoundingClientRect();
        return {
          src: img.currentSrc || img.getAttribute("src") || "",
          alt: img.getAttribute("alt"),
          hasAlt: img.hasAttribute("alt"),
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          renderedWidth: Math.round(rect.width),
          renderedHeight: Math.round(rect.height),
          loading: img.getAttribute("loading") || "eager",
          broken: img.complete && img.naturalWidth === 0,
          oversized: img.naturalWidth > 0 && rect.width > 0 && img.naturalWidth > rect.width * 2,
        };
      });

      const links = Array.from(document.querySelectorAll("a[href]")).slice(0, 100).map((a) => ({
        href: a.getAttribute("href") || "",
        resolved: a.href || "",
        text: (a.textContent || "").trim().slice(0, 80),
        internal: a.href?.startsWith(location.origin) || false,
        rel: a.getAttribute("rel") || "",
      }));

      // Application resources: key names & counts ONLY (never expose private storage values!)
      const localStorageKeys = [];
      try {
        for (let i = 0; i < Math.min(localStorage.length, 60); i++) {
          const k = localStorage.key(i);
          localStorageKeys.push({ key: k, sizeBytes: (localStorage.getItem(k) || "").length });
        }
      } catch {}
      const sessionStorageKeys = [];
      try {
        for (let i = 0; i < Math.min(sessionStorage.length, 60); i++) {
          const k = sessionStorage.key(i);
          sessionStorageKeys.push({ key: k, sizeBytes: (sessionStorage.getItem(k) || "").length });
        }
      } catch {}

      let serviceWorkers = [];
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          serviceWorkers = regs.map((r) => ({ scope: r.scope, active: Boolean(r.active), state: r.active?.state || "none" }));
        }
      } catch {}

      let cacheNames = [];
      try {
        if ("caches" in window) cacheNames = await caches.keys();
      } catch {}

      const manifestHref = document.querySelector('link[rel="manifest"]')?.href || "";

      // Real browser Performance APIs
      const nav = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource").slice(0, 150).map((r) => ({
        name: r.name,
        initiatorType: r.initiatorType,
        startTime: Math.round(r.startTime),
        duration: Math.round(r.duration),
        transferSize: Math.round(r.transferSize || 0),
        encodedBodySize: Math.round(r.encodedBodySize || 0),
        thirdParty: !r.name.startsWith(location.origin),
      }));

      const renderBlockingScripts = Array.from(document.querySelectorAll("script[src]"))
        .filter((s) => !s.defer && !s.async && s.type !== "module")
        .map((s) => s.src);

      const desktopOverflow = document.documentElement.scrollWidth > window.innerWidth + 2;

      return {
        title: document.title || "",
        finalUrl: location.href,
        origin: location.origin,
        domTree: buildTree(document.documentElement),
        totalDomNodes: document.querySelectorAll("*").length,
        stylesheets,
        images,
        links,
        localStorageKeys,
        sessionStorageKeys,
        serviceWorkers,
        cacheNames,
        manifestHref,
        desktopOverflow,
        renderBlockingScripts,
        perf: {
          lcp: window.__wingPerf?.lcp || null,
          cls: Math.round((window.__wingPerf?.cls || 0) * 1000) / 1000,
          fcp: window.__wingPerf?.fcp ?? null,
          ttfb: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
          domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
          loadEvent: nav ? Math.round(nav.loadEventEnd) : null,
          dns: nav ? Math.round(nav.domainLookupEnd - nav.domainLookupStart) : null,
          connect: nav ? Math.round(nav.connectEnd - nav.connectStart) : null,
          longTasks: window.__wingPerf?.longTasks || [],
          tbt: (window.__wingPerf?.longTasks || []).reduce((sum, t) => sum + Math.max(0, t.duration - 50), 0),
          extraErrors: window.__wingPerf?.errors || [],
        },
        resources,
        htmlSource: document.documentElement.outerHTML.slice(0, 220000),
      };
    });

    // Append any captured unhandledrejection errors
    for (const err of domAndPerf.perf.extraErrors || []) {
      consoleEvents.push({
        kind: "rejection",
        level: "error",
        source: "runtime",
        timestamp: Date.now(),
        message: scrub(err.message).slice(0, 1000),
        url: domAndPerf.finalUrl,
        line: null,
        column: null,
        stack: scrub(err.stack || "").slice(0, 1200),
        argsPreview: [],
      });
    }

    // Run axe-core real accessibility checks inside the live DOM.
    let accessibility = { available: false, violations: [], passesCount: 0 };
    const axeSource = loadAxeSource();
    if (axeSource) {
      try {
        await page.addScriptTag({ content: axeSource });
        const axeResult = await page.evaluate(async () => {
          const res = await window.axe.run(document, { resultTypes: ["violations", "passes"] });
          return {
            violations: res.violations.slice(0, 25).map((v) => ({
              id: v.id,
              impact: v.impact || "moderate",
              help: v.help,
              description: v.description,
              helpUrl: v.helpUrl,
              nodesCount: v.nodes.length,
              samples: v.nodes.slice(0, 3).map((n) => ({
                target: (n.target || []).join(" "),
                html: String(n.html || "").slice(0, 180),
              })),
            })),
            passesCount: res.passes.length,
          };
        });
        accessibility = { available: true, ...axeResult };
      } catch (e) {
        accessibility = { available: false, error: e.message, violations: [], passesCount: 0 };
      }
    }

    // Preserve the primary capture viewport in the workbench. A second resize could
    // trigger new requests and incorrectly mix mobile and desktop network evidence.
    let mobileCheck = null;
    if (options.device === "mobile" || !options.capturePreview) {
      if (options.device !== "mobile") {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(250);
      }
      mobileCheck = await page.evaluate(() => ({
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        hasViewportMeta: Boolean(document.querySelector('meta[name="viewport"]')),
      }));
    }

    // Cookies metadata only (no raw cookie values!)
    const rawCookies = await context.cookies().catch(() => []);
    const cookies = rawCookies.slice(0, 60).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      httpOnly: Boolean(c.httpOnly),
      secure: Boolean(c.secure),
      sameSite: c.sameSite || "Lax",
      valueLength: (c.value || "").length,
    }));

    // Compute third-party impact summary
    const thirdPartyResources = (domAndPerf.resources || []).filter((r) => r.thirdParty);
    const thirdPartyBytes = thirdPartyResources.reduce((s, r) => s + (r.transferSize || 0), 0);
    const totalTransferBytes = networkList.reduce((s, r) => s + (r.transferSize || 0), 0);

    // Strip internal tsStart fields before returning
    const cleanNetwork = snapshot();
    return {
      mode: launched.mode,
      measurementType: "laboratory",
      preview,
      observedAt: Date.now(),
      captureOptions: { device: options.device || "desktop", throttle: options.throttle || "none", disableCache: Boolean(options.disableCache) },
      durationMs: Date.now() - startedAt,
      url: safeUrl.href,
      finalUrl: domAndPerf.finalUrl,
      status: navRes?.status() || 0,
      title: domAndPerf.title,
      redirects,
      responsive: {
        desktop: viewport.width === 1440 ? { width: 1440, horizontalOverflow: domAndPerf.desktopOverflow } : null,
        capturedViewport: { ...viewport, horizontalOverflow: domAndPerf.desktopOverflow },
        mobile: mobileCheck,
      },
      dom: {
        totalNodes: domAndPerf.totalDomNodes,
        tree: domAndPerf.domTree,
        truncated: domAndPerf.totalDomNodes > 200,
      },
      styles: {
        stylesheets: domAndPerf.stylesheets,
      },
      images: {
        total: domAndPerf.images.length,
        broken: domAndPerf.images.filter((i) => i.broken),
        missingAlt: domAndPerf.images.filter((i) => !i.hasAlt),
        oversized: domAndPerf.images.filter((i) => i.oversized),
        list: domAndPerf.images,
      },
      links: {
        total: domAndPerf.links.length,
        internal: domAndPerf.links.filter((l) => l.internal).length,
        external: domAndPerf.links.filter((l) => !l.internal).length,
        list: domAndPerf.links.slice(0, 60),
      },
      network: cleanNetwork,
      dropped,
      console: consoleEvents,
      resources: {
        cookies,
        localStorage: domAndPerf.localStorageKeys,
        sessionStorage: domAndPerf.sessionStorageKeys,
        serviceWorkers: domAndPerf.serviceWorkers,
        caches: domAndPerf.cacheNames,
        manifestHref: domAndPerf.manifestHref,
      },
      performance: {
        measurementType: "laboratory",
        lcpMs: domAndPerf.perf.lcp?.value ?? null,
        lcpDetail: domAndPerf.perf.lcp || null,
        cls: domAndPerf.perf.cls,
        fcpMs: domAndPerf.perf.fcp,
        ttfbMs: domAndPerf.perf.ttfb,
        tbtMs: domAndPerf.perf.tbt,
        domContentLoadedMs: domAndPerf.perf.domContentLoaded,
        loadEventMs: domAndPerf.perf.loadEvent,
        speedIndexEstimateMs: domAndPerf.perf.fcp && domAndPerf.perf.lcp?.value
          ? Math.round((domAndPerf.perf.fcp + domAndPerf.perf.lcp.value) / 2)
          : null,
        inpMs: null, // Explicitly unavailable without real user interaction or CrUX field data.
        longTasks: domAndPerf.perf.longTasks,
        renderBlockingScripts: domAndPerf.renderBlockingScripts,
        jsExecutionTimeMs: Math.round(
          domAndPerf.perf.longTasks.reduce((s, t) => s + t.duration, 0),
        ),
        unusedJs: {
          totalBytes: jsTotalBytes,
          unusedBytes: jsUnusedBytes,
          unusedPct: jsTotalBytes ? Math.round((jsUnusedBytes / jsTotalBytes) * 100) : null,
          files: jsCoverageList.sort((a, b) => b.unusedBytes - a.unusedBytes).slice(0, 12),
        },
        unusedCss: {
          totalRules: cssTotalRules,
          unusedRules: cssUnusedRules,
          unusedPct: cssTotalRules ? Math.round((cssUnusedRules / cssTotalRules) * 100) : null,
        },
        thirdParty: {
          count: thirdPartyResources.length,
          transferBytes: thirdPartyBytes,
          topHosts: Object.entries(
            thirdPartyResources.reduce((acc, r) => {
              try {
                const h = new URL(r.name).host;
                acc[h] = (acc[h] || 0) + (r.transferSize || 0);
              } catch {}
              return acc;
            }, {}),
          )
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([host, bytes]) => ({ host, bytes })),
        },
        totalTransferBytes,
        resourceTimings: domAndPerf.resources.slice(0, 80),
      },
      accessibility,
    };
  } catch (error) {
    const reason = captureMessage(error, stage);
    console.warn("[capture]", stage, reason);
    if (networkList.length && !options.devtools) {
      return { mode:"partial-cdp", partial:true, warning:reason, observedAt:Date.now(),
        url:safeUrl.href, captureOptions:{ device:options.device || "desktop", throttle:options.throttle || "none", disableCache:Boolean(options.disableCache) }, durationMs:Date.now()-startedAt, network:snapshot(), dropped, console:consoleEvents };
    }
    throw Error(reason);
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    activeInspections = Math.max(0, activeInspections - 1);
  }
}

function captureMessage(error, stage) {
  const detail = String(error?.message || "");
  const code = detail.match(/net::ERR_[A-Z_]+/)?.[0];
  if (code) return "Page navigation failed (" + code + "). Check the target URL and connection.";
  if (/timeout/i.test(detail)) return "Browser capture timed out during " + stage + ".";
  if (/executable doesn't exist|not found/i.test(detail)) return "Chromium is missing on this worker. Rebuild the browser installation.";
  if (/shared librar|missing dependencies/i.test(detail)) return "Chromium runtime libraries are missing on this worker.";
  if (/closed|crash/i.test(detail)) return "Chromium closed during " + stage + ". Check worker resources.";
  return "Browser capture failed during " + stage + ". Check the worker configuration.";
}
