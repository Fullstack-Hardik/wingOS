/**
 * Evidence-backed 7-Category Recommendation Engine.
 * Works deterministically even when AI providers are unavailable.
 * Never fabricates metrics, scores, files, or guarantees.
 */

export const RECOMMENDATION_CATEGORIES = [
  "Critical Issues",
  "Performance Improvements",
  "SEO Improvements",
  "Accessibility Improvements",
  "Network Optimization",
  "JavaScript Issues",
  "Security Observations",
];

function classifyCategory(f) {
  if (f.severity === "critical") return "Critical Issues";
  const c = String(f.category || "").toLowerCase();
  if (c.includes("performance")) return "Performance Improvements";
  if (c.includes("seo")) return "SEO Improvements";
  if (c.includes("accessib")) return "Accessibility Improvements";
  if (c.includes("network") || c.includes("cors") || c.includes("api")) return "Network Optimization";
  if (c.includes("console") || c.includes("source")) return "JavaScript Issues";
  if (c.includes("security")) return "Security Observations";
  return "Critical Issues";
}

function docLinkFor(cat, id = "") {
  if (id.includes("lcp") || cat === "Performance Improvements") return "https://web.dev/articles/lcp";
  if (id.includes("cls")) return "https://web.dev/articles/cls";
  if (id.includes("tbt")) return "https://web.dev/articles/tbt";
  if (id.includes("csp")) return "https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP";
  if (id.includes("hsts")) return "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security";
  if (cat === "SEO Improvements") return "https://developers.google.com/search/docs/fundamentals/seo-starter-guide";
  if (cat === "Accessibility Improvements") return "https://www.w3.org/WAI/WCAG22/quickref/";
  if (cat === "Network Optimization") return "https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS";
  if (cat === "Security Observations") return "https://owasp.org/www-project-secure-headers/";
  return "https://developer.mozilla.org/en-US/docs/Web";
}

export function buildCategorizedRecommendations({ findings = [], lighthouse = null }) {
  const buckets = Object.fromEntries(RECOMMENDATION_CATEGORIES.map((c) => [c, []]));
  const seen = new Set();

  const push = (cat, item) => {
    const key = `${cat}|${item.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    buckets[cat].push(item);
  };

  for (const f of findings) {
    const cat = classifyCategory(f);
    push(cat, {
      id: f.id,
      title: f.title,
      severity: f.severity,
      affectedUrl: f.affectedUrl || "",
      resource: f.sourceRef?.file ? `${f.sourceRef.file}${f.sourceRef.line ? `:${f.sourceRef.line}` : ""}` : f.affectedUrl || "See evidence",
      evidence: f.evidence,
      expectedBenefit: f.expectedBenefit,
      fix: f.suggestedFix,
      docUrl: docLinkFor(cat, f.id),
      source: "WingOS Findings Engine",
    });
  }

  // Pull real failed/warning Lighthouse opportunities directly
  if (lighthouse?.categories) {
    for (const [key, catObj] of Object.entries(lighthouse.categories)) {
      const cat =
        key === "performance"
          ? "Performance Improvements"
          : key === "seo"
            ? "SEO Improvements"
            : key === "accessibility"
              ? "Accessibility Improvements"
              : "Security Observations";
      for (const a of catObj.audits || []) {
        if (a.status !== "failed" && a.status !== "warning") continue;
        const firstItem = a.items?.[0];
        push(cat, {
          id: `lh-${a.id}`,
          title: a.title,
          severity: a.status === "failed" ? (key === "accessibility" || key === "seo" ? "medium" : "high") : "low",
          affectedUrl: firstItem?.url || lighthouse.finalUrl || lighthouse.url,
          resource: firstItem?.selector || firstItem?.url || lighthouse.url,
          evidence: a.displayValue || a.description.slice(0, 180),
          expectedBenefit: firstItem?.wastedMs
            ? `Measured potential savings ~${firstItem.wastedMs} ms (lab estimate)`
            : firstItem?.wastedBytes
              ? `Measured potential savings ~${Math.round(firstItem.wastedBytes / 1024)} KB`
              : "Addresses a verified Lighthouse audit opportunity.",
          fix: a.description,
          docUrl: a.docUrl || docLinkFor(cat, a.id),
          source: `Lighthouse ${lighthouse.engineVersion || ""}`,
        });
      }
    }
  }

  return buckets;
}
