import { pageSpeed, compareRuns } from "./pagespeed.mjs";
import { keepReport } from "./lighthouse-reports.mjs";
/**
 * Local Lighthouse results can supplement Google PageSpeed measurements.
 * Caches recent Lighthouse audits per (owner, url) so SEO & Accessibility can reuse
 * a compatible Performance audit without double-running Chromium.
 */
import { existsSync } from "node:fs";
import { local } from "./db.mjs";
import { validateOutboundUrl } from "./net-guard.mjs";
import { runDeepSeoAnalysis } from "./seo-engine.mjs";
import { runDeepWebsiteInspection } from "./inspector-engine.mjs";
import { analyzeUrlServer } from "./integrations.mjs";
import { inspectSslCertificate } from "./modules/monitoring/ssl-check.mjs";
import { scrub } from "./inspect-utils.mjs";

const AUDIT_CACHE_TTL_MS = 5 * 60 * 1000;

function getCache() {
  if (!globalThis.wingLighthouseCache) {
    globalThis.wingLighthouseCache = new Map();
  }
  return globalThis.wingLighthouseCache;
}

async function findChromePath() {
  // Render installs Chromium in PLAYWRIGHT_BROWSERS_PATH, outside system PATH.
  const bundled = await import("playwright").then(({ chromium }) => chromium.executablePath()).catch(() => null);
  const candidates = [
    process.env.CHROME_PATH?.trim(),
    bundled,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || undefined;
}

function scorePct(cat) {
  return typeof cat?.score === "number" ? Math.round(cat.score * 100) : null;
}

function numVal(audit) {
  return typeof audit?.numericValue === "number" ? Math.round(audit.numericValue * 100) / 100 : null;
}

function mapAuditItem(a, category) {
  const details = a.details || {};
  const items = Array.isArray(details.items) ? details.items.slice(0, 6) : [];
  const sampleItems = items.map((it) => {
    const out = {};
    if (!it) return out;
    if (it.url) out.url = scrub(String(it.url).split(/[?#]/)[0]).slice(0, 260);
    if (it.node?.selector) out.selector = String(it.node.selector).slice(0, 180);
    if (it.node?.explanation) out.reason = scrub(String(it.node.explanation)).slice(0, 240);
    if (typeof it.wastedBytes === "number") out.wastedBytes = Math.round(it.wastedBytes);
    if (typeof it.wastedMs === "number") out.wastedMs = Math.round(it.wastedMs);
    if (typeof it.totalBytes === "number") out.totalBytes = Math.round(it.totalBytes);
    if (it.source?.url) out.sourceUrl = scrub(String(it.source.url).split(/[?#]/)[0]).slice(0, 220);
    return out;
  });

  const status =
    a.scoreDisplayMode === "error" ? "error" : a.scoreDisplayMode === "manual"
      ? "manual"
      : a.scoreDisplayMode === "notApplicable" || a.scoreDisplayMode === "informative"
        ? "info"
        : a.score === 1
          ? "passed"
          : a.score === null
            ? "info"
            : a.score >= 0.5
              ? "warning"
              : "failed";

  // Extract official web.dev / MDN doc link from description markdown if present
  const docMatch = String(a.description || "").match(/\((https:\/\/(?:developer\.chrome\.com|web\.dev|developer\.mozilla\.org|dequeuniversity\.com)[^)]+)\)/i);
  const cleanDesc = String(a.description || "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .slice(0, 420);

  return {
    id: a.id,
    category,
    title: a.title || a.id,
    status,
    score: typeof a.score === "number" ? Math.round(a.score * 100) : null,
    displayValue: a.displayValue || "",
    description: cleanDesc,
    docUrl: docMatch ? docMatch[1] : "",
    items: sampleItems.filter(item => Object.keys(item).length),
    itemCount: Array.isArray(details.items) ? details.items.length : null,
  };
}

function parseLhr(lhr, url, durationMs) {
  const audits = lhr.audits || {};
  const cats = lhr.categories || {};

  const categories = {};
  const buckets = { passed: [], failed: [], warnings: [], manualReview: [] };

  for (const [key, label] of [
    ["performance", "Performance"],
    ["accessibility", "Accessibility"],
    ["best-practices", "Best Practices"],
    ["seo", "SEO"],
  ]) {
    const cat = cats[key];
    if (!cat) continue;
    const mapped = (cat.auditRefs || [])
      .map((ref) => audits[ref.id])
      .filter((a) => a && a.scoreDisplayMode !== "notApplicable")
      .map((a) => mapAuditItem(a, label));

    categories[key] = {
      id: key,
      label,
      score: scorePct(cat),
      passedCount: mapped.filter((x) => x.status === "passed").length,
      failedCount: mapped.filter((x) => x.status === "failed").length,
      warningCount: mapped.filter((x) => x.status === "warning").length,
      manualCount: mapped.filter((x) => x.status === "manual").length,
      audits: mapped,
    };

    for (const m of mapped) {
      if (m.status === "failed") buckets.failed.push(m);
      else if (m.status === "warning") buckets.warnings.push(m);
      else if (m.status === "manual") buckets.manualReview.push(m);
      else if (m.status === "passed") buckets.passed.push(m);
    }
  }

  // Pull real lab metrics; INP is NEVER silently substituted with TBT.
  const metrics = {
    performanceScore: scorePct(cats.performance),
    accessibilityScore: scorePct(cats.accessibility),
    bestPracticesScore: scorePct(cats["best-practices"]),
    seoScore: scorePct(cats.seo),
    fcpMs: numVal(audits["first-contentful-paint"]),
    lcpMs: numVal(audits["largest-contentful-paint"]),
    speedIndexMs: numVal(audits["speed-index"]),
    tbtMs: numVal(audits["total-blocking-time"]),
    cls: typeof audits["cumulative-layout-shift"]?.numericValue === "number"
      ? Math.round(audits["cumulative-layout-shift"].numericValue * 1000) / 1000
      : null,
    ttfbMs: numVal(audits["server-response-time"]),
    interactiveMs: numVal(audits["interactive"]),
    mainthreadWorkMs: numVal(audits["mainthread-work-breakdown"]),
    bootupTimeMs: numVal(audits["bootup-time"]),
    totalByteWeight: numVal(audits["total-byte-weight"]),
    inpMs: null,
    inpNote: "Unavailable in lab Lighthouse runs — requires real user interaction or CrUX field data. Do not treat TBT as INP.",
  };

  return {
    activity: {
      requests: (audits["network-requests"]?.details?.items || []).map(item => ({
        url: scrub(String(item.url || "").split(/[?#]/)[0]).slice(0, 240),
        resourceType: item.resourceType,
        status: item.statusCode,
        transferSize: item.transferSize,
        durationMs: Number.isFinite(item.networkEndTime) && Number.isFinite(item.networkRequestTime)
          ? Math.round(item.networkEndTime - item.networkRequestTime) : null,
      })).sort((a,b) => (b.durationMs ?? -1) - (a.durationMs ?? -1)).slice(0,10),
      longTasks: (audits["long-tasks"]?.details?.items || [])
        .filter(t => Number.isFinite(t.duration) && Number.isFinite(t.startTime))
        .slice(0,50).map(({startTime,duration}) => ({startTime,duration})),
    },
    engine: "lighthouse",
    engineVersion: lhr.lighthouseVersion || "unknown",
    measurementType: "laboratory",
    runWarnings: (lhr.runWarnings || []).map(w => scrub(String(w)).slice(0, 400)).slice(0, 10),
    throttling: lhr.configSettings?.throttlingMethod,
    browser: lhr.userAgent?.match(/(?:HeadlessChrome|Chrome|Chromium)\/[\d.]+/)?.[0],
    capturedAt: lhr.fetchTime,
    formFactor: lhr.configSettings?.formFactor || "desktop",
    url,
    finalUrl: lhr.finalDisplayedUrl || lhr.finalUrl || url,
    fetchedAt: Date.now(),
    durationMs,
    scores: {
      performance: metrics.performanceScore,
      accessibility: metrics.accessibilityScore,
      bestPractices: metrics.bestPracticesScore,
      seo: metrics.seoScore,
    },
    metrics,
    categories,
    summary: {
      passed: buckets.passed.length,
      failed: buckets.failed.length,
      warnings: buckets.warnings.length,
      manualReview: buckets.manualReview.length,
    },
    runtimeError: lhr.runtimeError ? { code: lhr.runtimeError.code, message: lhr.runtimeError.message } : null,
  };
}

let activeLighthouse = 0;
const MAX_LIGHTHOUSE = 1;

export async function runLighthouseAudit(rawUrl, { owner = "anon", force = false, onlyCategories = ["performance", "accessibility", "best-practices", "seo"], formFactor = "desktop", onStage = null } = {}) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  const cacheKey = `${owner}|${safe.href}|${formFactor}`;
  const cache = getCache();
  if (!force) {
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.fetchedAt < AUDIT_CACHE_TTL_MS) {
      const hasAll = onlyCategories.every((c) => hit.categories?.[c]);
      if (hasAll) {
        return { ...hit, reusedCache: true };
      }
    }
  }

  if (activeLighthouse >= MAX_LIGHTHOUSE) {
    throw Error("A Lighthouse audit is already running. Wait a moment and retry.");
  }
  activeLighthouse++;
  let chrome = null;
  const started = Date.now();
  try {
    onStage?.("Launching Chromium for Lighthouse");
    // Lazy-load heavy Lighthouse modules so backend cold-boot stays under 300ms.
    const [{ default: lighthouse }, { launch: launchChrome }] = await Promise.all([
      import("lighthouse"),
      import("chrome-launcher"),
    ]);
    const chromePath = await findChromePath();
    if (!chromePath) throw Error("Browser testing is unavailable on this worker. Run a full audit for HTTP and SEO results.");
    chrome = await launchChrome({
      chromePath,
      chromeFlags: [
        "--headless=new",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        ...(process.env.CI || process.env.RENDER || process.platform === "linux" ? ["--no-sandbox"] : []),
      ],
    });

    onStage?.("Running Lighthouse");
    const flags = {
      port: chrome.port,
      output: "html",
      logLevel: "error",
      onlyCategories,
    };
    const config = {
      extends: "lighthouse:default",
      settings: {
        formFactor,
        screenEmulation:
          formFactor === "mobile"
            ? { mobile: true, width: 390, height: 844, deviceScaleFactor: 2, disabled: false }
            : { mobile: false, width: 1440, height: 900, deviceScaleFactor: 1, disabled: false },
        throttlingMethod: "simulate",
        maxWaitForLoad: 25000,
      },
    };
    const runnerResult = await lighthouse(safe.href, flags, config);
    if (!runnerResult?.lhr) throw Error("Lighthouse did not return a report.");
    const parsed = parseLhr(runnerResult.lhr, safe.href, Date.now() - started);
    parsed.reportId = keepReport(owner, runnerResult.report);
    if (!parsed.runtimeError) {
      if (cache.size >= 6) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, parsed);
    }
    return { ...parsed, reusedCache: false };
  } finally {
    activeLighthouse = Math.max(0, activeLighthouse - 1);
    if (chrome) {
      await Promise.resolve(chrome.kill()).catch(() => {});
    }
  }
}

/**
 * Combined Full Website Audit (SEO & Accessibility button):
 * Reuses latest compatible Lighthouse audit when available, combines with cheerio technical SEO,
 * SSL check, security headers, and optionally live Playwright/axe-core DOM evidence.
 */
export async function runFullWebsiteAudit(rawUrl, { owner = "anon", force = false, includeDeep = false, includeLighthouse = false, checkpoint = null, formFactor = 'desktop', onStage = null } = {}) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  const errors = [];
  const started = Date.now();
  const capture = async (source, fn) => {
    try { return await fn(); }
    catch (e) { errors.push({ source, message: scrub(String(e.message || "Check failed")).slice(0, 250) }); return null; }
  };

  // Independent, bounded HTTP checks. Neither a browser nor an external API is required.
  onStage?.("Measuring HTTP response, technical SEO and TLS");
  const [pageInfo, ssl, seo] = await Promise.all([
    capture("HTTP / Parse5", () => analyzeUrlServer(safe.href)),
    capture("TLS certificate", () => inspectSslCertificate(safe.href)),
    capture("Technical SEO / Cheerio", () => runDeepSeoAnalysis(safe.href)),
  ]);
  if (ssl?.error) errors.push({ source: "TLS certificate", message: ssl.error });

  // Real rendered metrics are opt-in and never substituted with HTML scores.
  let lh = null;
  let deep = null;
  if (includeLighthouse && checkpoint) {
    await checkpoint({
      url:safe.href, completedAt:Date.now(), status:"PARTIALLY COMPLETED", mode:"http",
      page:pageInfo, ssl, seo, lighthouse:null, checks:[{id:"lighthouse",state:"failed"}],
      errors:[...errors, {source:"Lighthouse",message:"Worker interrupted. Recovered HTTP, SEO and TLS results. Run analysis again for lab scores."}]
    });
  }
  if (includeLighthouse) {
    onStage?.("Measuring performance, accessibility, best practices and SEO");
    // Persist Google evidence before starting the memory-intensive local browser.
    const google = await pageSpeed(safe.href, formFactor, parseLhr).catch(()=>({error:"Google could not complete this measurement."}));
    // A second Chromium process competes with Next and the API on small instances.
    const limit = process.constrainedMemory?.() || 0;
    const smallWorker = limit ? limit <= 512 * 1024 ** 2 : Boolean(process.env.RENDER);
    if (smallWorker && google.report) {
      lh = { ...google.report, provider: "google", localReport: null,
        providerErrors: { local: "Local comparison skipped on this low-memory worker." } };
    } else if (smallWorker) {
      errors.push({ source: "Lighthouse", message: (google.error || "PageSpeed unavailable.") +
        " Local Chromium needs a larger worker. HTTP and SEO checks are shown separately." });
    } else {
      if (google.report && checkpoint) {
        await checkpoint({
          url:safe.href,completedAt:Date.now(),status:"PARTIALLY COMPLETED",mode:"extended",page:pageInfo,ssl,seo,
          lighthouse:{...google.report,provider:"google",providerErrors:{local:"Local worker interrupted."}},
          checks:[{id:"lighthouse",state:"measured"}],
          errors:[...errors,{source:"Local Lighthouse",message:"Worker interrupted. Google measurements recovered."}]
        });
      }
      lh = await capture("Lighthouse", () => compareRuns(
        () => runLighthouseAudit(safe.href, { owner, force, formFactor, onStage }),
        async () => google
      ));
    }
    if (lh?.runtimeError) errors.push({ source: "Lighthouse", message: "Page measurement incomplete." });
  }
  if (includeDeep) {
    onStage?.("Capturing optional browser evidence");
    deep = await capture("Playwright / axe-core", () => runDeepWebsiteInspection(safe.href, { onStage }));
    if (deep && !deep.accessibility?.available) errors.push({ source: "axe-core", message: "Accessibility engine unavailable." });
  }
  const checks = [
    { id: "http", label: "HTTP & metadata", state: pageInfo ? "measured" : "failed" },
    { id: "seo", label: "Technical SEO", state: seo ? "measured" : "failed" },
    { id: "tls", label: "TLS certificate", state: ssl?.applicable === false ? "not-applicable" : ssl && !ssl.error ? "measured" : "failed" },
    { id: "lighthouse", label: "Browser lab metrics", state: !includeLighthouse ? "optional" : lh && !lh.runtimeError ? "measured" : "failed" },
    { id: "browser", label: "Browser network & accessibility", state: !includeDeep ? "optional" : deep ? "measured" : "failed" },
  ];
  onStage?.("Preparing evidence report");
  return {
    url: safe.href, completedAt: Date.now(), durationMs: Date.now() - started,
    mode: includeDeep || includeLighthouse ? "extended" : "http",
    status: errors.length === 0 ? "COMPLETED" : pageInfo || seo || ssl || lh || deep ? "PARTIALLY COMPLETED" : "FAILED",
    checks, errors, page: pageInfo, ssl, seo, lighthouse: lh, deep,
  };
}
