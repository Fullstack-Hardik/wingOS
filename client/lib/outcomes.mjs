// Outcome-driven diagnostic analysis and transparent scoring from strictly observed telemetry.

import { matchRoute } from "./inspect.mjs";

export function aggregateEndpoints(rows = []) {
  const map = new Map();
  for (const r of rows) {
    const key = `${r.method || "GET"} ${r.path || "/"}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        method: r.method || "GET",
        path: r.path || "/",
        count: 0,
        failures: 0,
        latencies: [],
        lastStatus: 0,
        sources: new Set(),
      };
      map.set(key, entry);
    }
    entry.count++;
    if (!r.status || r.status >= 400) entry.failures++;
    if (typeof r.ms === "number" && r.ms >= 0) entry.latencies.push(r.ms);
    entry.lastStatus = r.status;
    if (r.source) entry.sources.add(r.source);
  }
  return [...map.values()]
    .map((e) => {
      const sorted = [...e.latencies].sort((a, b) => a - b);
      const avgMs = sorted.length
        ? Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length)
        : null;
      const p95Ms = sorted.length
        ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
        : null;
      const successRate = e.count
        ? Math.round(((e.count - e.failures) / e.count) * 100)
        : 0;
      return {
        key: e.key,
        method: e.method,
        path: e.path,
        count: e.count,
        failures: e.failures,
        successRate,
        avgMs,
        p95Ms,
        lastStatus: e.lastStatus,
        sources: [...e.sources].join(", "),
      };
    })
    .sort((a, b) => b.failures - a.failures || (b.p95Ms ?? 0) - (a.p95Ms ?? 0));
}

export function computeStatusDistribution(rows = []) {
  const buckets = { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, Unreadable: 0 };
  for (const r of rows) {
    if (!r.status) buckets.Unreadable++;
    else if (r.status < 300) buckets["2xx"]++;
    else if (r.status < 400) buckets["3xx"]++;
    else if (r.status < 500) buckets["4xx"]++;
    else buckets["5xx"]++;
  }
  return buckets;
}

export function computeAudits(page, network = [], events = []) {
  // SEO audit (strictly from observed HTML)
  let seo = null;
  if (page?.html) {
    const h = page.html;
    const checks = [
      { id: "title", label: "Document <title>", pass: Boolean(h.title), detail: h.title || "Missing" },
      {
        id: "description",
        label: "Meta description (50–160 chars ideal)",
        pass: h.description && h.descriptionLength >= 30 && h.descriptionLength <= 170,
        partial: h.description,
        detail: h.description ? `${h.descriptionLength} chars` : "Missing",
      },
      { id: "h1", label: "Single primary <h1>", pass: h.h1 === 1, detail: `${h.h1} found` },
      { id: "canonical", label: "Canonical link", pass: Boolean(h.canonical), detail: h.canonical || "Missing" },
      { id: "viewport", label: "Mobile viewport meta", pass: Boolean(h.viewport), detail: h.viewport ? "Present" : "Missing" },
      { id: "lang", label: "HTML lang attribute", pass: Boolean(h.lang), detail: h.lang || "Missing" },
      { id: "og", label: "OpenGraph title & image", pass: Boolean(h.ogTitle && h.ogImage), partial: Boolean(h.ogTitle || h.ogImage), detail: `${h.ogTitle ? "og:title" : "no title"} · ${h.ogImage ? "og:image" : "no image"}` },
      { id: "alt", label: "Images with alt attribute", pass: h.images === 0 || h.missingAlt === 0, detail: h.images ? `${h.images - h.missingAlt}/${h.images} valid` : "No images" },
    ];
    const pts = checks.reduce((sum, c) => sum + (c.pass ? 1 : c.partial ? 0.5 : 0), 0);
    seo = {
      score: Math.round((pts / checks.length) * 100),
      checks,
    };
  }

  // Security headers audit (strictly from observed HTTP headers)
  let security = null;
  if (page?.security) {
    const s = page.security;
    const isHttps = String(page.url || "").startsWith("https://");
    const checks = [
      { id: "csp", label: "Content-Security-Policy", pass: Boolean(s.contentSecurityPolicy), detail: s.cspHeader || "Missing", severity: "high" },
      { id: "hsts", label: "Strict-Transport-Security", pass: !isHttps || Boolean(s.strictTransportSecurity), detail: isHttps ? (s.hstsHeader || "Missing on HTTPS") : "N/A on HTTP localhost", severity: "medium" },
      { id: "xfo", label: "X-Frame-Options", pass: Boolean(s.xFrameOptions), detail: s.xFrameOptions || "Missing", severity: "medium" },
      { id: "xcto", label: "X-Content-Type-Options", pass: s.xContentTypeOptions?.toLowerCase() === "nosniff", detail: s.xContentTypeOptions || "Missing", severity: "medium" },
      { id: "ref", label: "Referrer-Policy", pass: Boolean(s.referrerPolicy), detail: s.referrerPolicy || "Missing", severity: "low" },
      { id: "perm", label: "Permissions-Policy", pass: Boolean(s.permissionsPolicy), detail: s.permissionsPolicy ? "Present" : "Missing", severity: "low" },
      { id: "powered", label: "No X-Powered-By tech leak", pass: !s.poweredBy, detail: s.poweredBy ? `Exposes: ${s.poweredBy}` : "Hidden", severity: "low" },
    ];
    if (!isHttps) checks.splice(checks.findIndex(c => c.id === "hsts"), 1);
    checks.push({
      id: "transport", label: "HTTPS transport", pass: isHttps,
      detail: isHttps ? "Encrypted request" : "Plain HTTP", severity: "high"
    });
    if (s.corsOrigin) checks.push({
      id: "cors", label: "CORS response origin",
      pass: s.corsOrigin !== "*",
      detail: s.corsOrigin === "*" ? "Public access declared. Confirm this response is public." : s.corsOrigin,
      severity: "info"
    });
    const pts = checks.filter((c) => c.pass).length;
    security = {
      score: Math.round((pts / checks.length) * 100),
      checks,
    };
  }

  // Performance summary (strictly from observed server timings & network rows)
  let performance = null;
  const latencies = network.map((r) => r.ms).filter((ms) => typeof ms === "number" && ms >= 0);
  if (page || latencies.length) {
    const sorted = [...latencies].sort((a, b) => a - b);
    const avgMs = sorted.length ? Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length) : page?.ms ?? null;
    const p95Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : page?.ms ?? null;
    const slowCount = latencies.filter((ms) => ms >= 1000).length;
    const renderBlockingScripts = page?.html?.externalScripts?.filter((s) => !s.defer && !s.async && s.type !== "module").length || 0;
    let score = 100;
    if (typeof (page?.ttfbMs ?? avgMs) === "number") {
      const ref = page?.ttfbMs ?? avgMs;
      if (ref > 1500) score -= 35;
      else if (ref > 600) score -= 18;
      else if (ref > 250) score -= 6;
    }
    if (slowCount > 0) score -= Math.min(30, slowCount * 8);
    if (renderBlockingScripts > 2) score -= Math.min(20, (renderBlockingScripts - 2) * 5);
    if ((page?.bytes || 0) > 180000) score -= 10;
    performance = {
      score: Math.max(0, score),
      ttfbMs: page?.ttfbMs ?? null,
      downloadMs: page?.downloadMs ?? null,
      totalMs: page?.ms ?? null,
      bytes: page?.bytes ?? null,
      avgMs,
      p95Ms,
      slowCount,
      renderBlockingScripts,
      totalScripts: page?.html?.scripts ?? 0,
      externalScriptsCount: page?.html?.externalScripts?.length ?? 0,
      stylesheetsCount: page?.html?.stylesheets?.length ?? 0,
    };
  }

  return { seo, security, performance };
}

/**
 * Generates outcome-driven findings with Confirmed / Inferred / Unavailable separation.
 */
export function buildOutcomeFindings({ page, network = [], events = [], code = { routes: [], notes: [] } }) {
  const findings = [];
  const errors = network.filter((x) => !x.status || x.status >= 400);
  const slow = network.filter((x) => typeof x.ms === "number" && x.ms >= 1000);
  const jsErrors = events.filter((x) => /error|exception|failed|rejection/i.test(`${x.kind} ${x.message}`));

  for (const row of errors.slice(0, 12)) {
    const matched = (code.routes || []).find((r) => matchRoute(r, row));
    const where = `${row.method} ${row.path}${matched ? ` → ${matched.file}:${matched.line}` : ""}`;
    if (!row.status) {
      findings.push({
        id: `net-0-${findings.length}`,
        category: "Network",
        severity: "high",
        certainty: "Confirmed",
        title: `Unreadable response on ${row.method} ${row.path}`,
        what: `Browser request to ${row.path} failed with unreadable status (0).`,
        where,
        evidence: `Observed HTTP status 0 after ${row.ms ?? "?"} ms via ${row.source || "client"}.`,
        why: "Inferred: Missing Access-Control-Allow-Origin header, TLS/certificate error, unreachable host/port, or blocked redirect.",
        impact: "Client-side code receives a network exception and cannot parse any response body.",
        fix: "Verify the target server is running, inspect CORS preflight/response headers, or re-test via Server Proxy mode.",
      });
    } else if (row.status >= 500) {
      findings.push({
        id: `net-5xx-${findings.length}`,
        category: "Network",
        severity: "critical",
        certainty: "Confirmed",
        title: `HTTP ${row.status} server error on ${row.method} ${row.path}`,
        what: `Upstream endpoint returned server failure HTTP ${row.status}.`,
        where,
        evidence: `Observed HTTP ${row.status} (${row.ms ?? "?"} ms)${matched ? `; candidate handler at ${matched.file} line ${matched.line}` : ""}.`,
        why: "Inferred: Unhandled exception, database connection failure, missing env variable, or upstream timeout inside the route handler.",
        impact: "Core API action fails for all users reaching this route.",
        fix: matched
          ? `Inspect try/catch error handling and DB calls in ${matched.file} around line ${matched.line}, and check server logs.`
          : "Inspect backend stack trace logs for this timestamp and verify database & environment variables.",
      });
    } else {
      findings.push({
        id: `net-4xx-${findings.length}`,
        category: row.status === 401 || row.status === 403 ? "Security" : "Network",
        severity: "medium",
        certainty: "Confirmed",
        title: `HTTP ${row.status} client error on ${row.method} ${row.path}`,
        what: `Server rejected ${row.method} ${row.path} with HTTP ${row.status}.`,
        where,
        evidence: `Observed HTTP ${row.status} (${row.ms ?? "?"} ms).`,
        why:
          row.status === 401
            ? "Inferred: Missing or expired session cookie / Bearer token."
            : row.status === 403
              ? "Inferred: Origin/CSRF policy mismatch or insufficient user permissions."
              : row.status === 404
                ? "Inferred: Route path, HTTP verb, or router mount prefix does not match backend registration."
                : "Inferred: Request payload failed server schema validation or hit rate limits.",
        impact: "User workflow is blocked at this request step.",
        fix:
          row.status === 401 || row.status === 403
            ? "Verify credentials/cookies, CORS Access-Control-Allow-Credentials, and Origin allowlist."
            : row.status === 404
              ? "Compare requested URL & HTTP method against registered route definitions in Source Code / Routes."
              : "Check request headers, Content-Type, and JSON body schema against backend validation rules.",
      });
    }
  }

  if (jsErrors.length) {
    findings.push({
      id: "console-errors",
      category: "Console",
      severity: "high",
      certainty: "Confirmed",
      title: `${jsErrors.length} runtime console error${jsErrors.length === 1 ? "" : "s"} observed`,
      what: `Captured runtime JS/console errors starting with: "${jsErrors[0].message}"`,
      where: "Browser Console / Runtime",
      evidence: `${jsErrors.length} error event(s) logged in Console telemetry.`,
      why: "Inferred: Uncaught TypeError, failed JSON parse after an HTTP error, or missing client-side null guard.",
      impact: "UI components can crash, freeze, or leave stale loading states.",
      fix: "Reproduce the first logged error in DevTools, inspect the call stack, and add defensive error boundaries / null checks.",
    });
  }

  if (slow.length) {
    const slowest = [...slow].sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0))[0];
    findings.push({
      id: "perf-slow",
      category: "Performance",
      severity: "medium",
      certainty: "Confirmed",
      title: `${slow.length} slow request${slow.length === 1 ? "" : "s"} (>= 1000 ms)`,
      what: `Slowest observed endpoint ${slowest.method} ${slowest.path} took ${slowest.ms} ms.`,
      where: `${slowest.method} ${slowest.path}`,
      evidence: `${slow.length} request(s) exceeded 1000 ms threshold (peak ${slowest.ms} ms).`,
      why: "Inferred: Unindexed database query, N+1 lookups, cold-start latency, or large uncached response payload.",
      impact: "Degrades perceived responsiveness and increases timeout risk under load.",
      fix: "Profile database query plans (EXPLAIN), add covering indexes on filter/sort columns, and cache or paginate responses.",
    });
  }

  if (page?.html) {
    const h = page.html;
    if (h.missingAlt > 0) {
      findings.push({
        id: "seo-missing-alt",
        category: "SEO",
        severity: "medium",
        certainty: "Confirmed",
        title: `${h.missingAlt} image${h.missingAlt === 1 ? "" : "s"} missing alt attribute`,
        what: `${h.missingAlt} out of ${h.images} <img> elements lack an alt attribute.`,
        where: page.url,
        evidence: `Parsed HTML DOM: ${h.missingAlt} missing alt of ${h.images} total images.`,
        why: "Confirmed omission in server-rendered HTML markup.",
        impact: "Harms screen-reader accessibility (WCAG 1.1.1) and image search indexing.",
        fix: 'Add descriptive alt="..." text to informative images, or alt="" on purely decorative images.',
      });
    }
    if (!h.description || h.h1 !== 1 || !h.title) {
      findings.push({
        id: "seo-meta-structure",
        category: "SEO",
        severity: "low",
        certainty: "Confirmed",
        title: "HTML metadata or heading structure gaps",
        what: `Observed title=${h.title ? "present" : "missing"}, description=${h.description ? "present" : "missing"}, h1 count=${h.h1}.`,
        where: `${page.url} (<head> / <h1>)`,
        evidence: `HTML inspection of first 256 KB.`,
        why: "Confirmed markup omission before client-side JS hydration.",
        impact: "Search engines may show suboptimal snippets or misinterpret page hierarchy.",
        fix: "Include a unique <title>, a 120–160 char <meta name=\"description\">, and exactly one semantic <h1>.",
      });
    }
    const blocking = (h.externalScripts || []).filter((s) => !s.defer && !s.async && s.type !== "module");
    if (blocking.length > 0) {
      findings.push({
        id: "perf-blocking-scripts",
        category: "Performance",
        severity: "low",
        certainty: "Confirmed",
        title: `${blocking.length} render-blocking <script> tag${blocking.length === 1 ? "" : "s"}`,
        what: `External scripts loaded without defer, async, or type="module": ${blocking.map((b) => b.src).slice(0, 3).join(", ")}`,
        where: page.url,
        evidence: `${blocking.length} synchronous external script tags found in HTML.`,
        why: "Confirmed <script src=...> attributes omit async/defer.",
        impact: "Delays HTML parsing and First Contentful Paint.",
        fix: 'Add defer or type="module" to non-critical scripts, or load them dynamically after hydration.',
      });
    }
  }

  if (page?.security) {
    const s = page.security;
    if (!s.contentSecurityPolicy) {
      findings.push({
        id: "sec-csp",
        category: "Security",
        severity: "high",
        certainty: "Confirmed",
        title: "Missing Content-Security-Policy header",
        what: "Target response did not include a Content-Security-Policy (CSP) header.",
        where: `${page.url} (HTTP Response Headers)`,
        evidence: "Observed header presence: Content-Security-Policy = false.",
        why: "Confirmed server/proxy configuration does not emit CSP.",
        impact: "Increases blast radius if an XSS or script-injection bug exists.",
        fix: "Configure a strict CSP header with nonce/hash script-src, object-src 'none', and frame-ancestors.",
      });
    }
    if (s.poweredBy) {
      findings.push({
        id: "sec-powered-by",
        category: "Security",
        severity: "low",
        certainty: "Confirmed",
        title: `Server leaks X-Powered-By: ${s.poweredBy}`,
        what: `Response includes X-Powered-By: ${s.poweredBy}.`,
        where: `${page.url} (Response Headers)`,
        evidence: `Header value observed: "${s.poweredBy}".`,
        why: "Framework default header left enabled.",
        impact: "Reveals backend stack fingerprint unnecessarily.",
        fix: "Disable X-Powered-By (app.disable('x-powered-by') in Express or poweredByHeader: false in Next.js).",
      });
    }
  }

  for (const item of (code.notes || []).slice(0, 6)) {
    findings.push({
      id: `code-note-${findings.length}`,
      category: "Source Code",
      severity: "low",
      certainty: "Confirmed",
      title: `Silent error handler in ${item.file}:${item.line}`,
      what: item.message,
      where: `${item.file} line ${item.line}`,
      evidence: `Static scan detected empty catch {} block on line ${item.line}.`,
      why: "Confirmed empty catch block suppresses runtime exceptions.",
      impact: "Failures silently fall through, making root causes invisible in logs.",
      fix: "Log structured error context or surface an explicit error state to the caller.",
    });
  }

  // Note unavailable visibility explicitly so findings never masquerade as full coverage.
  if (!page && !network.length && !events.length && !(code.routes || []).length) {
    findings.push({
      id: "unavailable-telemetry",
      category: "Overview",
      severity: "info",
      certainty: "Unavailable",
      title: "Awaiting observable telemetry",
      what: "No live URL fetch, HAR network capture, console stream, or source code has been collected for this project yet.",
      where: "Workspace",
      evidence: "0 requests, 0 console events, 0 scanned files.",
      why: "WingOS never generates simulated findings.",
      impact: "Run Analyze URL, send an API request, import a HAR file, or scan source code to populate real diagnostics.",
      fix: "Click Analyze URL in the toolbar above.",
    });
  }

  return findings;
}
