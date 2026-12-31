import {requestMetrics} from "./request-metrics.mjs";
import {callLinks} from "./symbols.mjs";
// Compact, data-only project evidence. No headers, bodies, credentials or raw source.
const redact = value => String(value ?? "").slice(0, 1400)
  .replace(/([?&][^\s#]*)|#[^\s]*/g, "")
  .replace(/\b(?:authorization|cookie|password|secret|token|api[-_]?key|bearer)\b\s*[:=]?\s*[^\n,;]*/gi, "[redacted]")
  .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
  .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[redacted]").slice(0, 320);
export function sameProjectOrigin(root, candidate) {
  try {
    if (typeof root !== "string" || typeof candidate !== "string" || !root.trim() || !candidate.trim()) return false;
    const a = new URL(root), b = new URL(candidate, a);
    return /^https?:$/.test(b.protocol) && !b.username && !b.password && a.origin === b.origin;
  } catch { return false; }
}

export function evidenceKey(value) {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

// Keep history visible in Network, but update advice from the newest browser capture and
// latest request outcome for each method/URL/source. No earlier failure masquerades as current.
export function latestNetworkEvidence(rows = [], deep = null) {
  const newestBrowserGroup = deep?.network?.at(-1)?.timingGroup;
  const indexed = new Map();
  for (const row of rows) {
    const source = row.evidenceSource || row.source || "Browser capture";
    if (source === "Browser CDP" && newestBrowserGroup && row.timingGroup !== newestBrowserGroup) continue;
    const key=[source,row.method || "GET",row.url || row.path || ""].join("|");
    indexed.delete(key);
    indexed.set(key,row);
  }
  return [...indexed.values()];
}
export function latestConsoleEvidence(events=[],deep=null) {
  if (!Array.isArray(deep?.console)) return events;
  return [...deep.console,...events.filter(e=>e.source==="manual" || (e.timestamp && e.timestamp>deep.observedAt))];
}

export function buildProjectKnowledge({ project, page, deep, seo, sslInfo, lighthouse, network = [], events = [], code = {}, findings = [], monitors = [], content = null, security = null }) {
  network = latestNetworkEvidence(network,deep);
  events = latestConsoleEvidence(events,deep);
  const {groups,measured,median,p95}=requestMetrics(network);
  const callSites=callLinks(code.modules||[]);
  const source = code.files ? {
    staticCallCount:callSites.length,
    staticCallExamples:callSites.slice(0,5).map(c=>({from:redact(c.from),target:redact(c.target),name:redact(c.name),line:c.line,jsx:c.jsx,inferred:c.inferred})),
    indexedModules:code.modules?.length, functionCount:code.modules?.reduce((n,m)=>n+(m.functions?.length||0),0),
    changes: code.changes, revision: code.commit || null, filesRead: code.files, filesEligible: code.available ?? null,
    truncated: Boolean(code.truncated), routeCount: code.routes?.length || 0,
    routes: (code.routes || []).slice(0, 20).map(r => ({ method: redact(r.method), path: redact(r.path), file: redact(r.file), line: r.line || null })),
    packages: (code.packages || []).slice(0, 12).map(p => redact(p.name)),
    paths: (code.paths || []).slice(0,45).map(redact),
    imports: (code.imports || []).filter(i => i.target?.startsWith("."))
      .sort((a,b)=>Number(findings.some(f=>f.sourceRef?.file===b.from))-Number(findings.some(f=>f.sourceRef?.file===a.from)))
      .slice(0,30).map(i=>({from:redact(i.from),target:redact(i.target)})),
  } : null;
  const problems = findings.slice(0, 12).map(f => ({
    title: redact(f.title), category: redact(f.category), severity: redact(f.severity),
    evidence: redact(f.evidence), confidence: redact(f.confidence),
    source: f.sourceRef?.file ? { file: redact(f.sourceRef.file), line: f.sourceRef.line || null, status: redact(f.sourceRef.status) } : null,
  }));
  const issues = network.filter(r => r.failed || r.status >= 400 || !r.status).slice(-10).map(r => ({
    method: redact(r.method), url: redact(r.url || r.path), status: r.status || null,
    source: redact(r.evidenceSource || r.source), reason: redact(r.failureReason), timeMs: r.durationMs ?? r.ms ?? null,
  }));
  const current = {
    http: page ? { at: page.observedAt || null, status: page.status, ms: page.ms, url: redact(page.finalUrl || page.url) } : null,
    browser: deep ? { at: deep.observedAt, url: redact(deep.finalUrl || deep.url), partial: Boolean(deep.partial), mode: redact(deep.mode),
      requests: deep.network?.length ?? null, errors: events.filter(e => e.level === "error" || ["error","exception","rejection"].includes(e.kind)).length } : null,
    network: { count: network.length, issues, groups, measured, medianMs:median,p95Ms:p95,
      latest:network.slice(-4).map(r=>({method:redact(r.method),status:r.status||null,timeMs:r.durationMs??r.ms??null,source:redact(r.evidenceSource||r.source)})) },
    console: events.filter(e => e.level === "error" || ["error","exception","rejection","warn"].includes(e.kind)).slice(-8)
      .map(e => ({ message: redact(e.message), url: redact(e.url), line: e.line ?? null, source: redact(e.source), stack: redact(e.stack), at: e.timestamp || null })),
    seo: seo ? { at: seo.observedAt || null, title:redact(seo.meta?.title),description:redact(seo.meta?.description), issues: (seo.issues || []).slice(0, 6).map(i => redact(i.title || i.id)) } : null,
    tls: sslInfo ? { valid: sslInfo.valid ?? null, applicable: sslInfo.applicable ?? null } : null,
    lighthouse: lighthouse ? { at: lighthouse.fetchedAt || lighthouse.observedAt || lighthouse.completedAt || null, scores: lighthouse.scores || null } : null,
    latestMonitor: monitors[0] ? { at: monitors[0].observedAt || monitors[0].created || null, status: monitors[0].httpStatus, available: monitors[0].available } : null,
    content: content ? { at: content.at, pages: content.totalPages, fonts: content.fonts, images: content.images, paths: content.paths } : null,
    security: security ? {
      commitSha: security.commitSha || null,
      sourceMode: security.sourceMode || null,
      stale: Boolean(security.stale),
      verifiedPassRate: security.verifiedPassRate ?? null,
      evidenceCoverage: security.evidenceCoverage ?? null,
      testCoverage: security.testCoverage ?? null,
      counts: security.counts || null,
      focusCategory: security.focusCategory || null,
      priorityChecks: (security.priorityChecks || []).slice(0, 8),
      unverifiedCategories: (security.unverifiedCategories || []).slice(0, 12),
      docs: (security.docs || []).slice(0, 6),
      limitations: (security.limitations || []).slice(0, 4).map(redact),
    } : null,
    source, findings: problems,
  };
  return { ...current, revision: evidenceKey(current) };
}
