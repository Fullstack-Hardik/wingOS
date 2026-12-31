// Pure client/server presenter that transforms raw evidence-based security results
// into the public, result-oriented 8-category WingOS Security Dashboard model.
// STRICT RULE: Never expose internal WingOS scanner/library names in output.

export const STANDARD_STATUS_META = {
  "Passed": { key: "passed", label: "Passed", tone: "green", tint: "green", decided: true },
  "Confirmed Vulnerability": { key: "confirmed", label: "Confirmed Vulnerability", tone: "red", tint: "red", decided: true },
  "Potential Risk": { key: "potential", label: "Potential Risk", tone: "orange", tint: "copper", decided: true },
  "Needs Improvement": { key: "needs-improvement", label: "Needs Improvement", tone: "amber", tint: "amber", decided: true },
  "Not Tested": { key: "not-tested", label: "Not Tested", tone: "slate", tint: "slate", decided: false },
  "Unavailable": { key: "unavailable", label: "Unavailable", tone: "violet", tint: "violet", decided: false },
  "Execution Error": { key: "error", label: "Execution Error", tone: "red", tint: "red", decided: false },
  "Not Applicable": { key: "na", label: "Not Applicable", tone: "slate", tint: "slate", decided: false },
};

export const DASHBOARD_CATEGORIES = [
  {
    id: "browser-runtime",
    letter: "A",
    title: "Browser & Runtime Security",
    shortTitle: "Browser",
    icon: "MonitorSmartphone",
    description: "Cookies, mixed content, runtime warnings, third-party scripts, and browser errors.",
  },
  {
    id: "http-network",
    letter: "B",
    title: "HTTP & Network Security",
    shortTitle: "HTTP / TLS",
    icon: "Globe",
    description: "HTTPS, TLS certificate health, HSTS, CSP, CORS, and response protection headers.",
  },
  {
    id: "source-code",
    letter: "C",
    title: "Source Code Security",
    shortTitle: "Source Code",
    icon: "FileCode2",
    description: "Injection risks, XSS patterns, unsafe execution, error handling, and weak crypto.",
  },
  {
    id: "api-security",
    letter: "D",
    title: "API Security",
    shortTitle: "API Security",
    icon: "Waypoints",
    description: "Endpoint authentication, validation, rate limiting, CORS rules, and error responses.",
  },
  {
    id: "auth-session",
    letter: "E",
    title: "Authentication & Session Security",
    shortTitle: "Auth & Session",
    icon: "UserCheck",
    description: "Login flows, session handling, protected routes, and access-control verification.",
  },
  {
    id: "dependencies",
    letter: "F",
    title: "Dependency Security",
    shortTitle: "Dependencies",
    icon: "Package",
    description: "Project packages, lockfile status, and known vulnerability advisories.",
  },
  {
    id: "secrets-data",
    letter: "G",
    title: "Secrets & Sensitive Data",
    shortTitle: "Secrets",
    icon: "KeyRound",
    description: "Credential hygiene, environment exposure, and database protection checks.",
  },
  {
    id: "html-content",
    letter: "H",
    title: "HTML & Content Security",
    shortTitle: "HTML & Content",
    icon: "Code2",
    description: "External scripts, mixed-content assets, unsafe HTML patterns, and content integrity.",
  },
];

export const ANALYSIS_STAGES = [
  { id: "collect", label: "Collecting project information" },
  { id: "browser", label: "Checking browser security" },
  { id: "network", label: "Analyzing network protection" },
  { id: "source", label: "Reviewing source code" },
  { id: "deps", label: "Checking dependencies" },
  { id: "api", label: "Reviewing API security" },
  { id: "auth", label: "Checking authentication" },
  { id: "validate", label: "Validating findings" },
  { id: "report", label: "Preparing security report" },
];

const INTERNAL_NAME_RE = /\b(cheerio|parse5|@lezer\/javascript|lezer|lighthouse|axe-core|playwright|wingos-rules|http-probe|node:tls|helmet|bullmq|ioredis)\b/gi;

function sanitizePublicText(text = "") {
  return String(text || "")
    .replace(INTERNAL_NAME_RE, "security check")
    .replace(/\bCodeMirror 6\b/g, "code editor")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function mapCategory(check) {
  const id = String(check?.id || "");
  const cat = String(check?.category || "");
  if (id === "cred-cookie-flags" || id === "mon-runtime-errors" || id === "mon-a11y-runtime") {
    return "browser-runtime";
  }
  if (id === "api-external-scripts") return "html-content";
  if (cat === "encryption" || id.startsWith("api-hdr-") || id === "api-headers-missing" || id === "cred-header-leak") {
    return "http-network";
  }
  if (cat === "code-review") return "source-code";
  if (cat === "api-security") return "api-security";
  if (cat === "authentication" || cat === "authorization") return "auth-session";
  if (cat === "dependencies") return "dependencies";
  if (cat === "credentials" || cat === "database" || cat === "configuration") return "secrets-data";
  if (cat === "input-validation") return "api-security";
  if (cat === "monitoring" || cat === "test-coverage") return "browser-runtime";
  return "source-code";
}

function mapStandardStatus(check) {
  const st = check?.status || "UNVERIFIED";
  const id = String(check?.id || "");
  const isHardening =
    id.startsWith("api-hdr-") ||
    id === "enc-hsts" ||
    id === "cred-header-leak" ||
    id === "enc-tls-expiry" ||
    check?.findingType === "Missing defense or hardening control";

  if (st === "PASSED") return "Passed";
  if (st === "NOT_APPLICABLE") return "Not Applicable";
  if (st === "ERROR") return "Execution Error";
  if (st === "NOT_TESTED") return "Not Tested";
  if (st === "UNVERIFIED") return "Unavailable";
  if (st === "FAILED") return check?.isTest || id === "enc-tls" ? "Confirmed Vulnerability" : "Needs Improvement";
  if (st === "STALE") return "Potential Risk";
  if (st === "WARNING") {
    if (isHardening) return "Needs Improvement";
    return "Potential Risk";
  }
  // INFORMATIONAL stays honest as Unavailable/Passed-free informational check
  return "Unavailable";
}

function mapSeverity(check, stdStatus) {
  if (stdStatus === "Passed" || stdStatus === "Not Applicable") return "Informational";
  if (stdStatus === "Not Tested" || stdStatus === "Unavailable" || stdStatus === "Execution Error") return "Unassigned";
  const raw = String(check?.severityLabel || check?.severity || "").toLowerCase();
  if (raw === "critical") return "Critical";
  if (raw === "high") return "High";
  if (raw === "medium" || raw === "moderate") return "Medium";
  if (raw === "low") return "Low";
  return stdStatus === "Needs Improvement" ? "Medium" : "Low";
}

function mapConfidence(check, stdStatus) {
  if (stdStatus === "Not Tested" || stdStatus === "Unavailable" || stdStatus === "Not Applicable") return "Not assessed";
  const c = String(check?.confidence || "").toLowerCase();
  if (c === "high") return "High";
  if (c === "medium") return "Medium";
  if (c === "low") return "Low";
  if (check?.isTest || check?.evidenceType === "runtime") return "High";
  if (check?.evidenceType === "static-analysis") return "Medium";
  return "Low";
}

function statusSeverityTint(status, severity) {
  if (status === "Confirmed Vulnerability") return severity === "Critical" ? "red" : "red";
  if (status === "Passed") return "green";
  if (status === "Execution Error") return "red";
  if (status === "Potential Risk") return "copper";
  if (status === "Needs Improvement") return "amber";
  if (status === "Unavailable") return "violet";
  return "slate";
}

function summarizeCategoryStatus(items = []) {
  if (!items.length) return "Unavailable";
  if (items.some((f) => f.status === "Confirmed Vulnerability")) return "Confirmed Vulnerability";
  if (items.some((f) => f.status === "Execution Error")) return "Execution Error";
  if (items.some((f) => f.status === "Potential Risk")) return "Potential Risk";
  if (items.some((f) => f.status === "Needs Improvement")) return "Needs Improvement";
  if (items.some((f) => f.status === "Passed")) return "Passed";
  if (items.every((f) => f.status === "Not Applicable")) return "Not Applicable";
  if (items.some((f) => f.status === "Not Tested")) return "Not Tested";
  return "Unavailable";
}

function plainSource(check) {
  const id = String(check?.id || "");
  if (id === "enc-tls" || id === "enc-tls-expiry") return "TLS check";
  if (id.startsWith("api-hdr-") || id === "enc-hsts" || id === "cred-header-leak" || id === "api-external-scripts") return "HTTP response";
  if (id === "mon-runtime-errors" || id === "mon-a11y-runtime") return "Browser session";
  if (check?.evidenceType === "test-report") return "Uploaded report";
  if (check?.evidenceType === "static-analysis" || check?.evidenceType === "repository") return "Project code";
  if (check?.evidenceType === "manifest") return "Project packages";
  return "Project check";
}

export function buildSecurityDashboard(report, extra = {}) {
  const rawChecks = Array.isArray(report?.checks) ? report.checks : [];
  const seenIds = new Set();
  const findings = [];

  for (const chk of rawChecks) {
    if (!chk?.id || seenIds.has(chk.id)) continue;
    seenIds.add(chk.id);

    const categoryId = mapCategory(chk);
    const catMeta = DASHBOARD_CATEGORIES.find((c) => c.id === categoryId) || DASHBOARD_CATEGORIES[2];
    const status = mapStandardStatus(chk);
    const statusMeta = STANDARD_STATUS_META[status] || STANDARD_STATUS_META["Unavailable"];
    const severity = mapSeverity(chk, status);
    const confidence = mapConfidence(chk, status);
    const firstRef = chk.sourceReferences?.[0] || null;
    const isActionable = ["Confirmed Vulnerability", "Potential Risk", "Needs Improvement"].includes(status);

    findings.push({
      id: chk.id,
      category: categoryId,
      categoryTitle: catMeta.title,
      categoryLetter: catMeta.letter,
      title: sanitizePublicText(chk.title),
      status,
      statusMeta,
      severity,
      confidence,
      tint: statusSeverityTint(status, severity),
      sourceTag: plainSource(chk),
      summary: sanitizePublicText(chk.whatDetected || chk.recorded || chk.evidence?.[0] || "Not measured yet."),
      expected: sanitizePublicText(chk.expected || ""),
      observed: sanitizePublicText(chk.recorded || chk.evidence?.[0] || "Not recorded."),
      affectedResource: sanitizePublicText(firstRef ? `${firstRef.file}${firstRef.line ? `:${firstRef.line}` : ""}` : chk.whereDetected || report?.projectName || "Project"),
      fileRef: firstRef ? { file: firstRef.file, line: firstRef.line || null } : null,
      evidence: (chk.evidence || []).map((e) => sanitizePublicText(e)).filter(Boolean),
      whyItMatters: sanitizePublicText(chk.whyItMatters || "Review this requirement against how your application serves users and data."),
      impact: sanitizePublicText(chk.potentialImpact || "Depends on whether this resource is exposed to untrusted input or public users."),
      remediation: (chk.recommendations || []).map((r) => sanitizePublicText(r)).filter(Boolean),
      verificationSteps: (chk.verificationSteps || []).map((v) => sanitizePublicText(v)).filter(Boolean),
      references: (chk.documentation || []).slice(0, 3),
      verified: statusMeta.decided,
      isActionable,
      timestamp: chk.measuredAt || report?.analyzedAt || null,
      canReviewWithAi: true,
    });
  }

  // Group into exact 8 categories (A–H) with zero duplicates
  const categories = DASHBOARD_CATEGORIES.map((def) => {
    const items = findings.filter((f) => f.category === def.id);
    const passed = items.filter((f) => f.status === "Passed").length;
    const confirmed = items.filter((f) => f.status === "Confirmed Vulnerability").length;
    const potential = items.filter((f) => f.status === "Potential Risk").length;
    const needsImprovement = items.filter((f) => f.status === "Needs Improvement").length;
    const notTested = items.filter((f) => f.status === "Not Tested").length;
    const unavailable = items.filter((f) => f.status === "Unavailable").length;
    const errors = items.filter((f) => f.status === "Execution Error").length;
    const na = items.filter((f) => f.status === "Not Applicable").length;
    const applicable = Math.max(0, items.length - na);
    const measured = passed + confirmed + potential + needsImprovement;
    const coveragePct = applicable > 0 ? Math.round((measured / applicable) * 100) : 0;
    const status = summarizeCategoryStatus(items);
    const statusMeta = STANDARD_STATUS_META[status] || STANDARD_STATUS_META["Unavailable"];

    return {
      ...def,
      status,
      statusMeta,
      tint: statusMeta.tint,
      findings: items,
      counts: {
        total: items.length,
        passed,
        confirmed,
        potential,
        needsImprovement,
        issues: confirmed + potential + needsImprovement,
        notTested,
        unavailable,
        errors,
        measured,
        applicable,
      },
      coveragePct,
    };
  });

  // Overall truthful metrics
  const passed = findings.filter((f) => f.status === "Passed").length;
  const confirmed = findings.filter((f) => f.status === "Confirmed Vulnerability").length;
  const potential = findings.filter((f) => f.status === "Potential Risk").length;
  const needsImprovement = findings.filter((f) => f.status === "Needs Improvement").length;
  const notTested = findings.filter((f) => f.status === "Not Tested").length;
  const unavailable = findings.filter((f) => f.status === "Unavailable").length;
  const errors = findings.filter((f) => f.status === "Execution Error").length;
  const na = findings.filter((f) => f.status === "Not Applicable").length;

  const critical = findings.filter((f) => f.isActionable && f.severity === "Critical").length;
  const high = findings.filter((f) => f.isActionable && f.severity === "High").length;
  const medium = findings.filter((f) => f.isActionable && f.severity === "Medium").length;
  const low = findings.filter((f) => f.isActionable && f.severity === "Low").length;

  const applicable = Math.max(0, findings.length - na);
  const measured = passed + confirmed + potential + needsImprovement;
  const coveragePct = applicable > 0 ? Math.round((measured / applicable) * 100) : 0;

  // Transparent score: only computed when at least 2 real checks have been decided.
  // Never penalizes Unavailable / Not Tested as vulnerabilities; clearly states Insufficient data otherwise.
  const decidedCount = passed + confirmed + potential + needsImprovement;
  let overallScore = null;
  if (decidedCount >= 2) {
    const weightedPoints = passed * 1.0 + needsImprovement * 0.45 + potential * 0.25;
    overallScore = Math.max(0, Math.min(100, Math.round((weightedPoints / decidedCount) * 100)));
  }

  // Priority vulnerabilities (confirmed or high/critical actionable risks first)
  const priorityFindings = findings
    .filter((f) => f.status === "Confirmed Vulnerability" || (f.isActionable && ["Critical", "High"].includes(f.severity)))
    .sort((a, b) => {
      const rank = { Critical: 0, High: 1, Medium: 2, Low: 3, Informational: 4, Unassigned: 5 };
      return (rank[a.severity] ?? 5) - (rank[b.severity] ?? 5);
    });

  // Top AI recommendations (highest value actionable findings)
  const aiRecommendations = findings
    .filter((f) => f.isActionable && f.remediation.length > 0)
    .sort((a, b) => {
      const sRank = { "Confirmed Vulnerability": 0, "Potential Risk": 1, "Needs Improvement": 2 };
      const sevRank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
      return (sRank[a.status] ?? 3) - (sRank[b.status] ?? 3) || (sevRank[a.severity] ?? 4) - (sevRank[b.severity] ?? 4);
    })
    .slice(0, 6);

  // Interactive Chart Data
  const riskDonut = [
    { name: "Critical", value: critical, color: "#f43f5e", filter: { severity: "Critical", actionable: true } },
    { name: "High", value: high, color: "#f97316", filter: { severity: "High", actionable: true } },
    { name: "Medium", value: medium, color: "#f59e0b", filter: { severity: "Medium", actionable: true } },
    { name: "Low", value: low, color: "#3b82f6", filter: { severity: "Low", actionable: true } },
    { name: "Passed", value: passed, color: "#22c55e", filter: { status: "Passed" } },
  ].filter((d) => d.value > 0);

  const categoryComparison = categories.map((c) => ({
    id: c.id,
    name: c.shortTitle,
    fullTitle: c.title,
    passed: c.counts.passed,
    issues: c.counts.issues,
    pending: c.counts.notTested + c.counts.unavailable,
    coveragePct: c.coveragePct,
  }));

  const passedVsIssues = [
    { name: "Passed", value: passed, color: "#22c55e", status: "Passed" },
    { name: "Confirmed", value: confirmed, color: "#f43f5e", status: "Confirmed Vulnerability" },
    { name: "Potential", value: potential, color: "#f97316", status: "Potential Risk" },
    { name: "Needs Fix", value: needsImprovement, color: "#f59e0b", status: "Needs Improvement" },
    { name: "Not Tested", value: notTested, color: "#64748b", status: "Not Tested" },
    { name: "Unavailable", value: unavailable, color: "#8b5cf6", status: "Unavailable" },
  ].filter((d) => d.value > 0);

  const sourceCodeItems = findings.filter((f) => f.category === "source-code");
  const sourceCodeDist = [
    { name: "Passed", value: sourceCodeItems.filter((f) => f.status === "Passed").length, color: "#22c55e" },
    { name: "High", value: sourceCodeItems.filter((f) => f.isActionable && ["Critical", "High"].includes(f.severity)).length, color: "#f97316" },
    { name: "Medium", value: sourceCodeItems.filter((f) => f.isActionable && f.severity === "Medium").length, color: "#f59e0b" },
    { name: "Low", value: sourceCodeItems.filter((f) => f.isActionable && f.severity === "Low").length, color: "#3b82f6" },
    { name: "Pending", value: sourceCodeItems.filter((f) => !f.verified).length, color: "#8b5cf6" },
  ].filter((d) => d.value > 0);

  const apiRows = report?.apiInventory || [];
  const apiDistCounts = { Guarded: 0, "Observed OK": 0, "Needs fix": 0, Pending: 0 };
  for (const r of apiRows) {
    if (r.posture === "Guarded (static)") apiDistCounts.Guarded++;
    else if (String(r.posture).startsWith("Observed") || String(r.posture).startsWith("HTTP success")) apiDistCounts["Observed OK"]++;
    else if (r.posture === "Needs review") apiDistCounts["Needs fix"]++;
    else apiDistCounts.Pending++;
  }
  const apiDistribution = Object.entries(apiDistCounts)
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({
      name,
      value,
      color: name === "Guarded" ? "#22c55e" : name === "Observed OK" ? "#3b82f6" : name === "Needs fix" ? "#f97316" : "#a855f7",
    }));

  const depRisk = (() => {
    const npm = (report?.importedReports || []).find((r) => r.kind === "npm-audit");
    const chk = (report?.checks || []).find((c) => c.id === "deps-sca-audit");
    if (!npm || !chk || chk.status === "NOT_TESTED") return null;
    const match = String(chk.evidence?.[0] || "").match(/Critical:\s*(\d+).*High:\s*(\d+).*Moderate:\s*(\d+).*Low:\s*(\d+)/i);
    if (!match) return null;
    return [
      { name: "Critical", value: Number(match[1]), color: "#f43f5e" },
      { name: "High", value: Number(match[2]), color: "#f97316" },
      { name: "Moderate", value: Number(match[3]), color: "#f59e0b" },
      { name: "Low", value: Number(match[4]), color: "#3b82f6" },
    ];
  })();

  return {
    analyzedAt: report?.analyzedAt || Date.now(),
    commitSha: report?.commitSha || null,
    sourceMode: report?.sourceMode || "unknown",
    sourceCoverage: report?.sourceCoverage || null,
    overallScore,
    hasEnoughData: decidedCount >= 2,
    decidedCount,
    coverage: { pct: coveragePct, measured, applicable },
    counts: {
      total: findings.length,
      critical,
      high,
      medium,
      low,
      passed,
      confirmed,
      potential,
      needsImprovement,
      review: confirmed + potential + needsImprovement,
      notTested,
      unavailable,
      errors,
    },
    categories,
    findings,
    priorityFindings,
    aiRecommendations,
    apiInventory: apiRows,
    dependencyBreakdown: report?.dependencyBreakdown || { total: 0, runtime: 0, dev: 0, imported: 0, lockfiles: [], items: [] },
    codeStructure: report?.codeStructure || [],
    requestFlow: report?.requestFlowPipeline || [],
    encryption: report?.encryptionBreakdown || { transport: [], application: [] },
    charts: {
      riskDonut,
      categoryComparison,
      passedVsIssues,
      sourceCodeDist,
      apiDistribution,
      depRisk,
      headerChecks: report?.headerChecksChart || [],
      tlsSummary: report?.tlsSummary || {},
      sourceIndex: report?.sourceIndexChart || {},
      radar: report?.categoryRadar || [],
    },
    extra,
  };
}

export function buildFindingAiPrompt(finding, projectName = "this project", commitSha = null) {
  if (!finding) return "";
  const lines = [
    `Security Finding Review for ${projectName}${commitSha ? ` (commit ${commitSha.slice(0, 7)})` : ""}`,
    ``,
    `Title: ${finding.title}`,
    `Category: ${finding.categoryTitle}`,
    `Status: ${finding.status}`,
    `Severity: ${finding.severity} | Confidence: ${finding.confidence}`,
    `Affected resource: ${finding.affectedResource}`,
    ``,
    `Observed result:`,
    finding.observed,
  ];
  if (finding.evidence?.length) {
    lines.push(``, `Evidence:`, ...finding.evidence.map((e) => `- ${e}`));
  }
  lines.push(
    ``,
    `Why this matters:`,
    finding.whyItMatters,
    ``,
    `Potential impact:`,
    finding.impact,
  );
  if (finding.remediation?.length) {
    lines.push(``, `Recommended fix:`, ...finding.remediation.map((r) => `- ${r}`));
  }
  if (finding.verificationSteps?.length) {
    lines.push(``, `Verification steps:`, ...finding.verificationSteps.map((v) => `- ${v}`));
  }
  lines.push(
    ``,
    `Please explain:`,
    `1. The exact problem and root cause based only on the evidence above.`,
    `2. The safest minimal fix (${finding.fileRef ? `for ${finding.fileRef.file}${finding.fileRef.line ? ` line ${finding.fileRef.line}` : ""}` : "configuration or code guidance"}).`,
    `3. Any side effects to watch for.`,
    `4. Exact steps to verify the fix.`,
  );
  return lines.join("\n");
}
