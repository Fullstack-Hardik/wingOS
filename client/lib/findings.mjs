// Centralized Outcome-Driven Findings, 7-Question Performance Explanations & AI Repair Prompt Generator.
// Strictly uses observed telemetry. Never invents files, line numbers, metrics, or field data.

import { matchRoute } from "./inspect.mjs";

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export function makeRepairPrompt({ project, title, severity, affectedUrl, evidence, sourceRef, suggestedFix, category }) {
  const srcLine = sourceRef?.file
    ? `- Verified / Candidate File: \`${sourceRef.file}\`${sourceRef.line ? ` (line ${sourceRef.line})` : ""}${sourceRef.commit ? ` @ \`${sourceRef.commit.slice(0, 7)}\`` : ""}`
    : "- Source Location: Not yet mapped — locate the relevant handler/component in the repository before editing.";

  return `## Fix Request: ${title}

**Project:** ${project?.name || "Web App"} (${project?.envType || "local"})
**Category:** ${category} | **Severity:** ${severity.toUpperCase()}
**Affected URL:** ${affectedUrl || project?.url || "N/A"}

### Detected Problem & Evidence
${evidence}

### Source Reference
${srcLine}

### Suggested Fix
${suggestedFix}

### Requirements
1. Inspect the existing project structure first and preserve all existing working functionality.
2. Apply the minimal, clean fix addressing the root cause above (avoid workarounds or suppressing errors).
3. Follow security best practices (do not leak secrets, disable auth, weaken CSP/CORS, or skip validation).
4. Verify the fix with a real test or live request check and confirm the issue no longer reproduces.
5. Report exact files changed and verification output.`;
}

function findCandidateSource(code, method, urlStr) {
  if (!code?.routes?.length || !urlStr) return null;
  try {
    const u = new URL(urlStr, "http://localhost");
    const matched = code.routes.find((r) => matchRoute(r, { method: method || "GET", path: u.pathname }));
    if (matched) {
      return {
        repo: code.repo || "",
        commit: code.commit || "",
        file: matched.file,
        line: matched.line,
        status: "Candidate route match",
      };
    }
  } catch {}
  return null;
}

/**
 * Generates the centralized, impact-prioritized findings list across all analysis modules.
 */
export function buildCentralFindings({ project, page, deep, seo, network = [], events = [], code = {} }) {
  const findings = [];
  const push = (item) => {
    const obj = {
      id: item.id || `f-${findings.length + 1}`,
      title: item.title,
      severity: item.severity || "info",
      category: item.category || "General",
      affectedUrl: item.affectedUrl || project?.url || "",
      evidence: item.evidence || "Observed during inspection.",
      technicalExplanation: item.technicalExplanation || item.evidence || "",
      simpleExplanation: item.simpleExplanation || item.technicalExplanation || "",
      rootCause: item.rootCause || null,
      possibleRootCause: item.possibleRootCause || null,
      sourceRef: item.sourceRef || null,
      suggestedFix: item.suggestedFix || "Review the affected component and re-run inspection.",
      expectedBenefit: item.expectedBenefit || "Improves reliability and user experience.",
      confidence: item.confidence || "Confirmed",
      verificationSteps: item.verificationSteps || ["Re-run the affected check in WingOS and confirm the issue is resolved."],
    };
    obj.repairPrompt = makeRepairPrompt({ project, ...obj });
    findings.push(obj);
  };

  // 1. Deep Inspector CDP Network & Console findings
  const netRows = deep?.network?.length
    ? deep.network.map((r) => ({
        url: r.url,
        method: r.method,
        status: r.status,
        ms: r.durationMs,
        failed: r.failed,
        corsError: r.corsError,
        failureReason: r.failureReason,
      }))
    : network.map((r) => ({
        url: r.path,
        method: r.method,
        status: r.status,
        ms: r.ms,
        failed: !r.status || r.status >= 400,
        corsError: r.status === 0,
        failureReason: r.status === 0 ? "Unreadable / CORS / Network error" : "",
      }));

  const failingNet = netRows.filter((r) => r.failed || r.status >= 400 || r.status === 0);
  for (const r of failingNet.slice(0, 12)) {
    const ref = findCandidateSource(code, r.method, r.url);
    const is5xx = r.status >= 500;
    const isCors = r.corsError || r.status === 0;
    push({
      id: `net-${r.method}-${r.status}-${findings.length}`,
      title: isCors
        ? `Blocked or unreadable request (${r.method})`
        : `HTTP ${r.status} on ${r.method} ${r.url.slice(0, 72)}`,
      severity: is5xx ? "critical" : isCors ? "high" : r.status === 401 || r.status === 403 ? "high" : "medium",
      category: isCors ? "CORS / Network" : "API / Network",
      affectedUrl: r.url,
      evidence: `${r.method} ${r.url} returned status ${r.status || 0}${r.ms != null ? ` in ${r.ms} ms` : ""}${r.failureReason ? ` (${r.failureReason})` : ""}.`,
      technicalExplanation: isCors
        ? "Browser could not read the response due to missing CORS headers, TLS mismatch, blocked redirect, or unreachable host."
        : is5xx
          ? `Server returned HTTP ${r.status}, indicating an unhandled exception or failing upstream dependency.`
          : `Server rejected the request with HTTP ${r.status}.`,
      simpleExplanation: isCors
        ? "Browser ne is request ko block kar diya ya server unreachable hai — CORS allowlist aur server status check karein."
        : is5xx
          ? "Backend API crash ya server error aa raha hai; users ka yeh feature kaam nahi karega."
          : "Client request galat path, missing login, ya invalid payload ki wajah se reject hui.",
      rootCause: is5xx || r.status >= 400 ? `Confirmed HTTP ${r.status} response from target.` : null,
      possibleRootCause: isCors
        ? "Missing Access-Control-Allow-Origin, invalid preflight OPTIONS response, or server offline."
        : is5xx
          ? "Unhandled exception, database connection failure, or missing env variable."
          : "Wrong endpoint URL, expired auth cookie/token, or schema mismatch.",
      sourceRef: ref,
      suggestedFix: isCors
        ? "Configure CORS headers (Access-Control-Allow-Origin, Credentials, Methods, Vary: Origin) and handle OPTIONS preflight."
        : ref
          ? `Inspect handler at ${ref.file}:${ref.line} and verify error handling & input validation.`
          : "Check backend logs for this timestamp and verify endpoint route & request payload.",
      expectedBenefit: "Restores failing user workflows and eliminates broken network calls.",
      confidence: "Confirmed",
      verificationSteps: [
        `Re-test ${r.method} ${r.url} in WingOS API Testing (compare Server Proxy vs Browser Direct).`,
        "Verify HTTP 2xx response and clean console output in Website Inspector.",
      ],
    });
  }

  // 2. Slow APIs / Requests
  const slowRows = netRows.filter((r) => typeof r.ms === "number" && r.ms >= 1000);
  if (slowRows.length) {
    const worst = [...slowRows].sort((a, b) => (b.ms || 0) - (a.ms || 0))[0];
    push({
      id: "perf-slow-requests",
      title: `${slowRows.length} slow request(s) >= 1000 ms`,
      severity: worst.ms >= 3000 ? "high" : "medium",
      category: "Performance",
      affectedUrl: worst.url,
      evidence: `Peak latency ${worst.ms} ms on ${worst.method} ${worst.url} (${slowRows.length} total slow requests).`,
      technicalExplanation: "One or more HTTP responses exceeded 1 second end-to-end.",
      simpleExplanation: "Kuch API requests slow load ho rahi hain, jisse page lagging feel hota hai.",
      possibleRootCause: "Unindexed database queries, N+1 lookups, cold starts, or large uncompressed payloads.",
      sourceRef: findCandidateSource(code, worst.method, worst.url),
      suggestedFix: "Inspect database query execution plans (EXPLAIN), add compound indexes, enable compression, and cache static reads.",
      expectedBenefit: "Faster response times and noticeably snappier UI interactions.",
      confidence: "Confirmed",
    });
  }

  // 3. Console / Runtime JS errors
  const allConsole = deep?.console?.length ? deep.console : events;
  const runtimeErrors = allConsole.filter((c) => ["error", "exception", "rejection"].includes(c.kind));
  if (runtimeErrors.length) {
    const first = runtimeErrors[0];
    push({
      id: "console-runtime-errors",
      title: `${runtimeErrors.length} JavaScript / console error(s) detected`,
      severity: runtimeErrors.some((e) => e.kind === "exception" || e.kind === "rejection") ? "high" : "medium",
      category: "Console",
      affectedUrl: first.url || project?.url || "",
      evidence: `${first.kind.toUpperCase()}: "${first.message}"${first.line ? ` at line ${first.line}:${first.column || 1}` : ""}`,
      technicalExplanation: "Live browser session emitted runtime error/exception events.",
      simpleExplanation: "Page chalte waqt JavaScript error aa raha hai jo buttons ya UI ko break kar sakta hai.",
      sourceRef: first.url && first.line ? { file: first.url, line: first.line, status: "Verified browser location" } : null,
      possibleRootCause: "Null/undefined property access, failed API JSON parse, or missing error boundary.",
      suggestedFix: "Inspect the logged stack trace, add defensive guards and error boundaries, and verify failing sub-requests.",
      expectedBenefit: "Prevents silent UI crashes and broken interactions.",
      confidence: "Confirmed",
    });
  }

  // 4. Deep Performance (LCP, CLS, TBT, Render-blocking, Unused JS/CSS)
  const perf = deep?.performance;
  if (perf) {
    if (perf.lcpMs !== null && perf.lcpMs > 2500) {
      push({
        id: "perf-lcp",
        title: `Slow Largest Contentful Paint (${perf.lcpMs} ms)`,
        severity: perf.lcpMs > 4000 ? "high" : "medium",
        category: "Performance",
        affectedUrl: deep.finalUrl || project?.url,
        evidence: `Measured lab LCP = ${perf.lcpMs} ms${perf.lcpDetail?.element ? ` (element: <${perf.lcpDetail.element}>)` : ""}. Target <= 2500 ms.`,
        technicalExplanation: "Largest visible element took longer than Core Web Vitals 'Good' threshold in lab measurement.",
        simpleExplanation: "User ko main hero text ya image dikhne mein time lag raha hai.",
        possibleRootCause: "Slow TTFB, render-blocking scripts/CSS, or large unoptimized hero image.",
        suggestedFix: "Optimize/preload hero image (WebP/AVIF, explicit width/height), defer non-critical JS, and cut server TTFB.",
        expectedBenefit: "Faster perceived load and better search ranking signals.",
        confidence: "Confirmed",
      });
    }
    if (perf.cls > 0.1) {
      push({
        id: "perf-cls",
        title: `High Cumulative Layout Shift (${perf.cls})`,
        severity: perf.cls > 0.25 ? "high" : "medium",
        category: "Performance",
        affectedUrl: deep.finalUrl || project?.url,
        evidence: `Measured lab CLS = ${perf.cls} (Good <= 0.10).`,
        technicalExplanation: "Visible DOM elements shifted unexpectedly during page load without recent user input.",
        simpleExplanation: "Page load hote waqt buttons/text hil rahe hain, jisse user galat click kar sakta hai.",
        possibleRootCause: "Images/ads/banners without fixed aspect-ratio or late-loading web fonts.",
        suggestedFix: "Set explicit width/height or CSS aspect-ratio on media containers and use font-display: swap.",
        expectedBenefit: "Stable visual layout and smoother reading experience.",
        confidence: "Confirmed",
      });
    }
    if (perf.tbtMs > 200) {
      push({
        id: "perf-tbt",
        title: `Main-thread blocking (${perf.tbtMs} ms TBT)`,
        severity: perf.tbtMs > 600 ? "high" : "medium",
        category: "Performance",
        affectedUrl: deep.finalUrl || project?.url,
        evidence: `${perf.longTasks.length} long task(s) detected totaling ${perf.jsExecutionTimeMs} ms; TBT = ${perf.tbtMs} ms.`,
        technicalExplanation: "Long JavaScript tasks (>50ms) blocked the browser main thread during load.",
        simpleExplanation: "Heavy JavaScript chalne ki wajah se clicks aur scrolling freeze/delay ho sakte hain.",
        suggestedFix: "Code-split heavy libraries, lazy-load charts/modals, and defer non-critical third-party scripts.",
        expectedBenefit: "Much better responsiveness on mid-range laptops and phones.",
        confidence: "Confirmed",
      });
    }
    if (perf.unusedJs?.unusedPct >= 40 && perf.unusedJs?.unusedBytes > 50000) {
      push({
        id: "perf-unused-js",
        title: `High unused JavaScript (${perf.unusedJs.unusedPct}% unused estimate)`,
        severity: "low",
        category: "Performance",
        affectedUrl: deep.finalUrl || project?.url,
        evidence: `CDP coverage estimate: ${Math.round(perf.unusedJs.unusedBytes / 1024)} KB unused out of ${Math.round(perf.unusedJs.totalBytes / 1024)} KB.`,
        technicalExplanation: "A large share of downloaded JS bytecode never executed during initial page load.",
        simpleExplanation: "Browser extra JavaScript download kar raha hai jo initial page par use hi nahi ho raha.",
        suggestedFix: "Use dynamic import(), tree-shake large packages (e.g., ECharts core), and remove dead code.",
        expectedBenefit: "Smaller bundle download and faster parse/execute time.",
        confidence: "Inferred",
      });
    }
  }

  // 5. Accessibility (axe-core)
  if (deep?.accessibility?.violations?.length) {
    for (const v of deep.accessibility.violations.slice(0, 6)) {
      push({
        id: `a11y-${v.id}`,
        title: `Accessibility: ${v.help} (${v.nodesCount} element${v.nodesCount === 1 ? "" : "s"})`,
        severity: v.impact === "critical" ? "high" : v.impact === "serious" ? "medium" : "low",
        category: "Accessibility",
        affectedUrl: deep.finalUrl || project?.url,
        evidence: `axe-core rule "${v.id}" (${v.impact}) flagged ${v.samples?.[0]?.target || "DOM node"}`,
        technicalExplanation: v.description,
        simpleExplanation: "Screen-reader ya keyboard users ke liye is element ko use karna mushkil ho sakta hai.",
        suggestedFix: `Fix ${v.id} according to WCAG guidelines (${v.helpUrl}).`,
        expectedBenefit: "Improves accessibility compliance and usability for all users.",
        confidence: "Confirmed",
      });
    }
  }

  // 6. Responsive overflow & broken images
  if (deep?.responsive?.mobile?.horizontalOverflow) {
    push({
      id: "resp-mobile-overflow",
      title: "Horizontal overflow on mobile viewport (390px)",
      severity: "medium",
      category: "Responsive UI",
      affectedUrl: deep.finalUrl || project?.url,
      evidence: `scrollWidth=${deep.responsive.mobile.scrollWidth}px exceeds viewport=${deep.responsive.mobile.width}px.`,
      technicalExplanation: "One or more elements exceed the 390px mobile viewport width.",
      simpleExplanation: "Phone par website sideways scroll ho rahi hai.",
      suggestedFix: "Use responsive CSS grids/flex wrapping, max-width: 100%, and overflow-x: auto on wide tables.",
      expectedBenefit: "Clean, native mobile layout without awkward scrolling.",
      confidence: "Confirmed",
    });
  }
  if (deep?.images?.broken?.length) {
    push({
      id: "img-broken",
      title: `${deep.images.broken.length} broken image(s) detected`,
      severity: "high",
      category: "Website Inspector",
      affectedUrl: deep.finalUrl || project?.url,
      evidence: deep.images.broken.slice(0, 4).map((i) => i.src || "(no src)").join(", "),
      technicalExplanation: "Image finished loading with naturalWidth === 0.",
      simpleExplanation: "Website par kuch images load nahi ho rahi hain.",
      suggestedFix: "Check image file paths, CDN URLs, CORS permissions, and broken asset deployments.",
      expectedBenefit: "Eliminates broken visual placeholders.",
      confidence: "Confirmed",
    });
  }

  // 7. Security Headers & Cookies
  const sec = page?.security;
  if (sec) {
    if (!sec.contentSecurityPolicy) {
      push({
        id: "sec-csp",
        title: "Missing Content-Security-Policy (CSP) header",
        severity: "high",
        category: "Security",
        affectedUrl: page.url,
        evidence: "HTTP response did not include Content-Security-Policy.",
        technicalExplanation: "Without CSP, any injected script can execute freely in the user's browser.",
        simpleExplanation: "CSP header na hone se XSS attacks ka risk badh jata hai.",
        suggestedFix: "Add a strict Content-Security-Policy header using nonces/hashes for scripts and frame-ancestors 'none'.",
        expectedBenefit: "Significantly reduces XSS and script-injection blast radius.",
        confidence: "Confirmed",
      });
    }
    if (String(page.url || "").startsWith("https://") && !sec.strictTransportSecurity) {
      push({
        id: "sec-hsts",
        title: "Missing Strict-Transport-Security (HSTS) header",
        severity: "medium",
        category: "Security",
        affectedUrl: page.url,
        evidence: "HTTPS response lacks Strict-Transport-Security.",
        technicalExplanation: "Browsers are not instructed to enforce HTTPS on future visits.",
        simpleExplanation: "First visit par HTTP downgrade attacks ka minor risk rehta hai.",
        suggestedFix: "Add Strict-Transport-Security: max-age=31536000; includeSubDomains.",
        expectedBenefit: "Enforces encrypted connections permanently.",
        confidence: "Confirmed",
      });
    }
    if (sec.poweredBy) {
      push({
        id: "sec-x-powered-by",
        title: `Server exposes X-Powered-By: ${sec.poweredBy}`,
        severity: "low",
        category: "Security",
        affectedUrl: page.url,
        evidence: `Header value observed: "${sec.poweredBy}".`,
        technicalExplanation: "Exposes backend framework fingerprinting unnecessarily.",
        simpleExplanation: "Server attackers ko apna framework version dikha raha hai.",
        suggestedFix: "Disable X-Powered-By (poweredByHeader: false in Next.js or app.disable('x-powered-by') in Express).",
        expectedBenefit: "Reduces unnecessary technology fingerprinting.",
        confidence: "Confirmed",
      });
    }
  }

  // 8. Technical SEO Issues (from cheerio SEO engine or basic HTML audit)
  if (seo?.issues?.length) {
    for (const iss of seo.issues.slice(0, 10)) {
      push({
        id: iss.id,
        title: `SEO: ${iss.title}`,
        severity: iss.severity,
        category: "SEO",
        affectedUrl: iss.url,
        evidence: iss.evidence,
        technicalExplanation: iss.explanation,
        simpleExplanation: iss.explanation,
        suggestedFix: iss.fix,
        expectedBenefit: "Improves search crawlability, social previews, and discoverability.",
        confidence: "Confirmed",
      });
    }
  } else if (page?.html && (!page.html.title || !page.html.description || page.html.missingAlt > 0)) {
    push({
      id: "seo-basic-gaps",
      title: "On-page SEO metadata gaps detected",
      severity: "low",
      category: "SEO",
      affectedUrl: page.url,
      evidence: `title=${Boolean(page.html.title)}, description=${Boolean(page.html.description)}, missingAlt=${page.html.missingAlt}`,
      technicalExplanation: "Static HTML inspection found missing title, meta description, or image alt attributes.",
      simpleExplanation: "Search engines aur social media previews ke liye zaroori metadata missing hai.",
      suggestedFix: "Run the dedicated SEO tab for deep checks (robots.txt, sitemap.xml, headings, structured data).",
      expectedBenefit: "Better search snippet clarity and accessibility.",
      confidence: "Confirmed",
    });
  }

  // 9. Source code static findings
  for (const n of (code?.notes || []).slice(0, 6)) {
    push({
      id: `code-catch-${n.file}-${n.line}`,
      title: `Empty catch block hides errors in ${n.file}:${n.line}`,
      severity: "low",
      category: "Source Code",
      affectedUrl: n.file,
      evidence: `Static analysis matched an empty catch {} block at ${n.file} line ${n.line}.`,
      technicalExplanation: n.message,
      simpleExplanation: "Yeh file errors ko silently ignore kar rahi hai, jisse bugs debug karna mushkil hota hai.",
      sourceRef: { repo: code.repo || "", commit: code.commit || "", file: n.file, line: n.line, status: "Verified static line" },
      suggestedFix: "Log sanitized error context or return/display an explicit error state.",
      expectedBenefit: "Makes silent failures observable in logs and monitoring.",
      confidence: "Confirmed",
    });
  }

  return findings.sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9),
  );
}

/**
 * Generates the 7-question explanation card data for every core performance metric.
 */
export function buildPerformanceMetricsGuide(deep, page, network = []) {
  const p = deep?.performance;
  const fallbackTtfb = page?.ttfbMs ?? null;
  const slowCount = network.filter((r) => (r.ms ?? 0) >= 1000).length;

  return [
    {
      id: "lcp",
      label: "Largest Contentful Paint (LCP)",
      type: "Laboratory (Playwright)",
      unit: "ms",
      value: p?.lcpMs ?? null,
      status: p?.lcpMs == null ? "unavailable" : p.lcpMs <= 2500 ? "good" : p.lcpMs <= 4000 ? "needs-work" : "poor",
      meaning: "Measures how long the largest visible hero text or image takes to paint.",
      measured: p?.lcpMs != null ? `${p.lcpMs} ms` : "Run Website Inspector to measure",
      verdict: p?.lcpMs == null ? "Unavailable" : p.lcpMs <= 2500 ? "Good (<= 2.5s)" : p.lcpMs <= 4000 ? "Needs Improvement" : "Poor (> 4s)",
      cause: p?.lcpMs > 2500 ? "Slow server TTFB, render-blocking scripts/CSS, or oversized hero media." : "Within recommended lab range.",
      resource: p?.lcpDetail?.url || (p?.lcpDetail?.element ? `<${p.lcpDetail.element}>` : "Not identified"),
      improve: "Preload LCP image, serve WebP/AVIF, defer blocking scripts, and optimize server TTFB.",
      expected: p?.lcpMs > 2500 ? "Typically improves LCP by 25–50% on heavy pages." : "Maintain below 2500 ms.",
    },
    {
      id: "cls",
      label: "Cumulative Layout Shift (CLS)",
      type: "Laboratory (Playwright)",
      unit: "score",
      value: p?.cls ?? null,
      status: p?.cls == null ? "unavailable" : p.cls <= 0.1 ? "good" : p.cls <= 0.25 ? "needs-work" : "poor",
      meaning: "Measures unexpected visual layout jumping while the page loads.",
      measured: p?.cls != null ? `${p.cls}` : "Run Website Inspector to measure",
      verdict: p?.cls == null ? "Unavailable" : p.cls <= 0.1 ? "Good (<= 0.10)" : p.cls <= 0.25 ? "Needs Improvement" : "Poor (> 0.25)",
      cause: p?.cls > 0.1 ? "Unsized images/embeds or dynamically injected UI shifting content." : "Stable layout observed.",
      resource: "Check images and banners rendered above the fold.",
      improve: "Add explicit width/height or CSS aspect-ratio and reserve space for async content.",
      expected: p?.cls > 0.1 ? "Can bring CLS down near 0.00–0.05." : "Maintain below 0.10.",
    },
    {
      id: "fcp",
      label: "First Contentful Paint (FCP)",
      type: "Laboratory (Playwright)",
      unit: "ms",
      value: p?.fcpMs ?? null,
      status: p?.fcpMs == null ? "unavailable" : p.fcpMs <= 1800 ? "good" : p.fcpMs <= 3000 ? "needs-work" : "poor",
      meaning: "Time until the browser paints the very first pixel of text or image.",
      measured: p?.fcpMs != null ? `${p.fcpMs} ms` : "Run Website Inspector to measure",
      verdict: p?.fcpMs == null ? "Unavailable" : p.fcpMs <= 1800 ? "Good (<= 1.8s)" : "Needs Improvement",
      cause: p?.fcpMs > 1800 ? "High TTFB or synchronous CSS/JS in <head>." : "Fast initial paint.",
      resource: p?.renderBlockingScripts?.[0] || "Document <head> stylesheets/scripts",
      improve: "Inline critical CSS, add defer/async to scripts, and enable CDN edge caching.",
      expected: "Faster perceived startup by 150–600 ms.",
    },
    {
      id: "ttfb",
      label: "Time to First Byte (TTFB)",
      type: p?.ttfbMs != null ? "Laboratory (Navigation API)" : "Server HTTP Fetch",
      unit: "ms",
      value: p?.ttfbMs ?? fallbackTtfb,
      status: (p?.ttfbMs ?? fallbackTtfb) == null ? "unavailable" : (p?.ttfbMs ?? fallbackTtfb) <= 600 ? "good" : (p?.ttfbMs ?? fallbackTtfb) <= 1200 ? "needs-work" : "poor",
      meaning: "Time until the server sends the first byte of the HTTP response.",
      measured: (p?.ttfbMs ?? fallbackTtfb) != null ? `${p?.ttfbMs ?? fallbackTtfb} ms` : "Analyze URL or run Inspector",
      verdict: (p?.ttfbMs ?? fallbackTtfb) == null ? "Unavailable" : (p?.ttfbMs ?? fallbackTtfb) <= 600 ? "Good (<= 600ms)" : "Slow Server Response",
      cause: (p?.ttfbMs ?? fallbackTtfb) > 600 ? "Cold start, slow DB query, or uncached SSR rendering." : "Server responds promptly.",
      resource: page?.url || deep?.finalUrl || "Primary document endpoint",
      improve: "Add database indexes, cache expensive SSR/API responses, and reduce server hops.",
      expected: "Improves every downstream Core Web Vital simultaneously.",
    },
    {
      id: "tbt",
      label: "Total Blocking Time (TBT)",
      type: "Laboratory (Long Tasks API)",
      unit: "ms",
      value: p?.tbtMs ?? null,
      status: p?.tbtMs == null ? "unavailable" : p.tbtMs <= 200 ? "good" : p.tbtMs <= 600 ? "needs-work" : "poor",
      meaning: "Total time main thread was blocked by tasks longer than 50 ms during load.",
      measured: p?.tbtMs != null ? `${p.tbtMs} ms (${p.longTasks?.length || 0} long tasks)` : "Run Website Inspector to measure",
      verdict: p?.tbtMs == null ? "Unavailable" : p.tbtMs <= 200 ? "Good (<= 200ms)" : "Main-thread contention",
      cause: "Large JS bundle execution, heavy hydration, or third-party trackers.",
      resource: p?.unusedJs?.files?.[0]?.url || "Main JS bundle",
      improve: "Split routes, lazy-load visualization bundles, and trim unused dependencies.",
      expected: "Smoother input response and lower INP risk.",
    },
    {
      id: "speed-index",
      label: "Speed Index (Lab Estimate)",
      type: "Laboratory Proxy (FCP/LCP avg)",
      unit: "ms",
      value: p?.speedIndexEstimateMs ?? null,
      status: p?.speedIndexEstimateMs == null ? "unavailable" : p.speedIndexEstimateMs <= 3400 ? "good" : "needs-work",
      meaning: "Estimate of how quickly visible page content populates (not full Lighthouse filmstrip).",
      measured: p?.speedIndexEstimateMs != null ? `~${p.speedIndexEstimateMs} ms` : "Run Website Inspector to measure",
      verdict: p?.speedIndexEstimateMs == null ? "Unavailable" : p.speedIndexEstimateMs <= 3400 ? "Good range" : "Slow visual progression",
      cause: "Delayed hero paint or heavy render-blocking resources.",
      resource: "Critical rendering path assets",
      improve: "Prioritize above-the-fold CSS/media and shrink initial JS.",
      expected: "Better perceived visual completeness.",
    },
    {
      id: "inp",
      label: "Interaction to Next Paint (INP)",
      type: "Real-User Field Data",
      unit: "ms",
      value: null,
      status: "unavailable",
      meaning: "Responsiveness delay from real user clicks/taps/keypresses to the next visual frame.",
      measured: "Unavailable (requires real user field data or CrUX)",
      verdict: "Unavailable",
      cause: "Synthetic passive loads do not generate real user interaction latencies.",
      resource: "Use TBT as a lab proxy, or connect WingOS Monitoring SDK for real interaction telemetry.",
      improve: "Keep click handlers fast (<50ms) and avoid heavy synchronous state updates.",
      expected: "Verified once real user telemetry is collected.",
    },
  ];
}

/**
 * Directly answers the 9 executive overview questions from strictly observed data.
 */
export function buildOverviewAnswers({ page, deep, seo, network = [], events = [], findings = [] }) {
  const hasAny = Boolean(page || deep || seo || network.length || events.length);
  const netList = deep?.network?.length ? deep.network : network;
  const failedApis = netList.filter((r) => r.failed || !r.status || r.status >= 400).length;
  const jsErrors = (deep?.console?.length ? deep.console : events).filter((e) =>
    ["error", "exception", "rejection"].includes(e.kind),
  ).length;
  const seoIssues = seo?.issues?.length ?? (page?.html ? (!page.html.title || !page.html.description || page.html.missingAlt > 0 ? 1 : 0) : null);
  const secIssues = findings.filter((f) => f.category === "Security").length;
  const topFix = findings[0] || null;
  const lcp = deep?.performance?.lcpMs;
  const ttfb = deep?.performance?.ttfbMs ?? page?.ttfbMs;

  return [
    { q: "Is my website working?", a: !hasAny ? "Not inspected yet" : (deep?.status || page?.status || 0) >= 200 && (deep?.status || page?.status || 0) < 400 ? `Yes (HTTP ${deep?.status || page?.status})` : `Issue detected (HTTP ${deep?.status || page?.status || 0})`, tone: !hasAny ? "neutral" : (deep?.status || page?.status || 0) >= 200 && (deep?.status || page?.status || 0) < 400 ? "good" : "bad" },
    { q: "Is my website slow?", a: lcp != null ? (lcp > 2500 ? `Yes (${lcp} ms LCP)` : `No (${lcp} ms LCP)`) : ttfb != null ? (ttfb > 600 ? `Slow TTFB (${ttfb} ms)` : `Fast TTFB (${ttfb} ms)`) : "Run Inspector", tone: (lcp != null && lcp > 2500) || (ttfb != null && ttfb > 600) ? "warn" : lcp != null || ttfb != null ? "good" : "neutral" },
    { q: "Are my APIs working?", a: !netList.length ? "No API traffic captured" : failedApis > 0 ? `${failedApis} failing/blocked` : `${netList.length} OK`, tone: !netList.length ? "neutral" : failedApis > 0 ? "bad" : "good" },
    { q: "Are there JS errors?", a: !hasAny ? "Not inspected yet" : jsErrors > 0 ? `${jsErrors} error(s)` : "None observed", tone: !hasAny ? "neutral" : jsErrors > 0 ? "bad" : "good" },
    { q: "Are there SEO problems?", a: seoIssues === null ? "Run SEO check" : seoIssues > 0 ? `${seoIssues} issue(s)` : "Clean baseline", tone: seoIssues === null ? "neutral" : seoIssues > 0 ? "warn" : "good" },
    { q: "Are there security concerns?", a: !page && !deep ? "Not inspected yet" : secIssues > 0 ? `${secIssues} gap(s)` : "No header gaps", tone: !page && !deep ? "neutral" : secIssues > 0 ? "warn" : "good" },
    { q: "What should I fix first?", a: topFix ? topFix.title : hasAny ? "No critical issues found" : "Run Inspect Website", tone: topFix ? (topFix.severity === "critical" || topFix.severity === "high" ? "bad" : "warn") : "neutral" },
    { q: "Expected benefit?", a: topFix ? topFix.expectedBenefit : "Run inspection to prioritize impact", tone: "neutral" },
  ];
}
