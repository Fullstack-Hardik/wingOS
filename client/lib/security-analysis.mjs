import {groupFor,revisionState} from "./evidence.mjs";
// Modular, evidence-based Defensive Security Analysis Engine for WingOS.
// Pure deterministic processing: zero fabricated scores, zero secret values,
// zero invented files or line numbers. Reuses existing repository and runtime observations.

import { getDocsForCategory, getCompactDocIndex } from "./security-docs.mjs";

export const SECURITY_STATUSES = [
  "PASSED",
  "FAILED",
  "WARNING",
  "INFORMATIONAL",
  "UNVERIFIED",
  "NOT_APPLICABLE",
  "NOT_TESTED",
  "ERROR",
  "STALE",
];

export const STATUS_META = {
  PASSED: { label: "Passed", tone: "green", tint: "green", verified: true, applicable: true },
  FAILED: { label: "Failed", tone: "red", tint: "red", verified: true, applicable: true },
  WARNING: { label: "Needs fix", tone: "orange", tint: "amber", verified: true, applicable: true },
  INFORMATIONAL: { label: "Info", tone: "blue", tint: "blue", verified: false, applicable: true },
  UNVERIFIED: { label: "Check needed", tone: "violet", tint: "violet", verified: false, applicable: true },
  NOT_APPLICABLE: { label: "N/A", tone: "grey", tint: "slate", verified: false, applicable: false },
  NOT_TESTED: { label: "Not run yet", tone: "cyan", tint: "cyan", verified: false, applicable: true },
  ERROR: { label: "Error", tone: "red", tint: "red", verified: false, applicable: true },
  STALE: { label: "Outdated", tone: "orange", tint: "copper", verified: false, applicable: true },
};

export const CATEGORY_DEFINITIONS = [
  { id: "code-review", code: "01", title: "Code Review", icon: "FileCode2", shortDesc: "Static structure, coverage & defensive conventions" },
  { id: "dependencies", code: "02", title: "Dependencies", icon: "Package", shortDesc: "Declared, imported, configured & audited packages" },
  { id: "credentials", code: "03", title: "Credentials", icon: "KeyRound", shortDesc: "Masked secret hygiene & exposure verification" },
  { id: "authentication", code: "04", title: "Authentication", icon: "UserCheck", shortDesc: "Login, session, token & MFA evidence" },
  { id: "authorization", code: "05", title: "Authorization", icon: "ShieldAlert", shortDesc: "Roles, ownership & access-control coverage" },
  { id: "input-validation", code: "06", title: "Input Validation", icon: "Filter", shortDesc: "Schemas, request parsing & upload guards" },
  { id: "api-security", code: "07", title: "API Security", icon: "Globe", shortDesc: "HTTP headers, CORS, rate limits & API evidence" },
  { id: "database", code: "08", title: "Database", icon: "Database", shortDesc: "Declared clients, validation & privilege separation" },
  { id: "encryption", code: "09", title: "Encryption", icon: "Lock", shortDesc: "HTTPS, TLS certificate health & HSTS" },
  { id: "configuration", code: "10", title: "Configuration", icon: "SlidersHorizontal", shortDesc: "Environment separation, hygiene & build config" },
  { id: "monitoring", code: "11", title: "Monitoring", icon: "Activity", shortDesc: "Logging, error tracking & uptime telemetry" },
  { id: "test-coverage", code: "12", title: "Test Coverage", icon: "ClipboardCheck", shortDesc: "Unit, integration, audit & CI security reports" },
];

/* ------------------ Redaction & Safety Helpers (Normalizer) ------------------ */

const SECRET_RE = /\b(?:authorization|cookie|set-cookie|password|passwd|secret|token|api[-_]?key|bearer|private[-_]?key|mongodb(?:\+srv)?:\/\/|postgres(?:ql)?:\/\/|mysql:\/\/|redis:\/\/)\b[^\n,;]*/gi;

export function redactText(value, maxLen = 280) {
  return String(value ?? "")
    .replace(SECRET_RE, "[redacted]")
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
    .replace(/([?&][^\s#]*)|#[^\s]*/g, "")
    .replace(/\b[A-Za-z0-9+/=_-]{36,}\b/g, "[redacted]")
    .slice(0, maxLen);
}

function safeRef(file, line = null, label = "") {
  if (!file || typeof file !== "string") return null;
  if (file.includes("..") || /^https?:/i.test(file) || /(?:\.env|\.pem|\.key|id_rsa|secret|credential)/i.test(file)) {
    return null;
  }
  return {
    file: file.slice(0, 240),
    line: Number.isInteger(line) && line > 0 ? line : null,
    label: label ? redactText(label, 80) : "",
  };
}

function makeCheck({
  id,
  category,
  title,
  status = "UNVERIFIED",
  severity = null,
  confidence = null,
  evidenceType = "configuration",
  evidence = [],
  expected = "",
  recorded = "",
  sourceReferences = [],
  recommendations = [],
  verificationSteps = [],
  commitSha = null,
  measuredAt = null,
  verifiedAt = null,
  isTest = false,
  isStale = false,
}) {
  const safeStatus = SECURITY_STATUSES.includes(status) ? status : "UNVERIFIED";
  const finalStatus = isStale && ["PASSED", "FAILED", "WARNING"].includes(safeStatus) ? "STALE" : safeStatus;
  return {
    id,
    category,
    title: redactText(title, 140),
    status: finalStatus,
    severity: severity || null,
    confidence: confidence || null,
    evidenceType,
    evidence: (Array.isArray(evidence) ? evidence : [evidence]).filter(Boolean).slice(0, 6).map((e) => redactText(e, 260)),
    expected: redactText(expected, 220),
    recorded: redactText(recorded, 220),
    sourceReferences: sourceReferences.filter(Boolean).slice(0, 6),
    recommendations: recommendations.filter(Boolean).slice(0, 5).map((r) => redactText(r, 240)),
    verificationSteps: verificationSteps.filter(Boolean).slice(0, 4).map((v) => redactText(v, 200)),
    documentation: getDocsForCategory(category, 3),
    commitSha: commitSha || null,
    measuredAt: measuredAt || null,
    verifiedAt: verifiedAt || null,
    isTest: Boolean(isTest),
  };
}

/* ------------------ Repository Context Manager Helpers ------------------ */

function normalizePackageName(spec = "") {
  const s = String(spec || "").trim();
  if (!s || s.startsWith(".") || s.startsWith("/") || s.startsWith("node:")) return "";
  if (s.startsWith("@")) return s.split("/").slice(0, 2).join("/");
  return s.split("/")[0];
}

function collectRepoSignals(code = {}, treeFiles = []) {
  const packages = Array.isArray(code?.packages) ? code.packages : [];
  const routes = Array.isArray(code?.routes) ? code.routes : [];
  const middleware = Array.isArray(code?.middleware) ? code.middleware : [];
  const guards = Array.isArray(code?.guards) ? code.guards : [];
  const imports = Array.isArray(code?.imports) ? code.imports : [];
  const notes = Array.isArray(code?.notes) ? code.notes : [];
  const securitySignals = Array.isArray(code?.securitySignals) ? code.securitySignals : [];
  const paths = (treeFiles.length ? treeFiles.map((f) => f?.path || f) : code?.paths || [])
    .filter((p) => typeof p === "string");

  const guardsByFile = new Map();
  for (const g of guards) {
    if (g?.file) guardsByFile.set(g.file, g);
  }

  const pkgByName = new Map();
  for (const p of packages) {
    if (!p?.name) continue;
    const key = p.name.toLowerCase();
    if (!pkgByName.has(key)) pkgByName.set(key, p);
  }

  const importedPkgs = new Set();
  for (const imp of imports) {
    const pkgName = normalizePackageName(imp?.target);
    if (pkgName) importedPkgs.add(pkgName.toLowerCase());
  }

  const mwNames = new Set(middleware.map((m) => String(m?.name || "").toLowerCase()));

  const hasPkg = (names) => names.filter((n) => pkgByName.has(n.toLowerCase()));
  const getPkgState = (name) => {
    const key = name.toLowerCase();
    const declared = pkgByName.has(key);
    const imported = importedPkgs.has(key);
    const configured = [...mwNames].some((m) => m.includes(key.replace(/^express-/, "")));
    return {
      name,
      version: pkgByName.get(key)?.version || null,
      file: pkgByName.get(key)?.file || null,
      dev: Boolean(pkgByName.get(key)?.dev),
      declared,
      installed: false, // Not verified from manifest alone without lockfile/node_modules audit
      imported,
      configured,
      tested: false,
    };
  };

  const isNext = pkgByName.has("next");
  const isExpress = pkgByName.has("express");
  const isFastify = pkgByName.has("fastify");
  const hasReact = pkgByName.has("react");
  const framework = isNext
    ? "Next.js"
    : isExpress
      ? "Express"
      : isFastify
        ? "Fastify"
        : hasReact
          ? "React"
          : packages.length
            ? "JavaScript/Node.js"
            : null;

  const manifests = paths.filter((p) => /(?:^|\/)(package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i.test(p));
  const testFiles = paths.filter((p) => /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(p));
  const ciFiles = paths.filter((p) => /^\.github\/workflows\/.+\.ya?ml$/i.test(p));
  const configFiles = paths.filter((p) => /(?:^|\/)(?:next\.config\.[cm]?[jt]s|tsconfig\.json|Dockerfile|\.gitignore|eslint\.config\.[cm]?js|\.eslintrc.*|render\.yaml|vercel\.json)$/i.test(p));
  const sensitivePathCount = paths.filter((p) => /(?:^|\/)\.env(?!\.example|\.sample|\.template)|\.(?:pem|key|p12|pfx)$|id_rsa/i.test(p)).length;
  const authRoutes = routes.filter((r) => /\/(?:auth|login|signin|signup|register|logout|session|oauth|token|password|otp|mfa|verify)/i.test(r?.path || ""));
  const adminRoutes = routes.filter((r) => /\/(?:admin|roles?|permissions?|internal|manage)/i.test(r?.path || ""));

  return {
    loaded: Boolean(code?.files > 0),
    filesRead: Number(code?.files) || 0,
    filesEligible: code?.available ?? null,
    skipped: Number(code?.skipped) || 0,
    truncated: Boolean(code?.truncated),
    commitSha: code?.commit || null,
    repo: code?.repo || null,
    framework,
    isNext,
    isExpress,
    packages,
    pkgByName,
    importedPkgs,
    routes,
    middleware,
    guards,
    guardsByFile,
    notes,
    securitySignals,
    paths,
    manifests,
    testFiles,
    ciFiles,
    configFiles,
    sensitivePathCount,
    authRoutes,
    adminRoutes,
    hasPkg,
    getPkgState,
  };
}

/* ------------------ Security Test Report Reader (Authorized Imports) ------------------ */

export function parseImportedSecurityReport(rawText) {
  let data;
  try {
    data = typeof rawText === "string" ? JSON.parse(rawText) : rawText;
  } catch {
    throw Error("Imported file must be valid JSON.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw Error("Report JSON must be an object.");
  }

  // Accept aggregate Jest-compatible JSON only. Never persist test output or paths.
  if ("numTotalTests" in data) {
    const {numTotalTests:total,numPassedTests:passed,numFailedTests:failed,
      numPendingTests:pending=0,numTodoTests:todo=0,numFailedTestSuites:failedSuites=0}=data;
    if (![total,passed,failed,pending,todo,failedSuites].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000)
      || total!==passed+failed+pending+todo || (!failed && (failedSuites || data.success===false))) {
      throw Error("Inconsistent test counts or a suite failed before tests ran. Check the CI report.");
    }
    data={label:"CI test results",commitSha:data.commitSha,passed,failed,skipped:pending+todo};
  }

  // Format 1: npm audit --json (v7+)
  if (data.metadata?.vulnerabilities && typeof data.metadata.vulnerabilities === "object") {
    const v = data.metadata.vulnerabilities;
    const num = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Math.min(100000, Math.floor(Number(x))) : 0);
    const levels=["critical","high","moderate","low","info"];
    if(!Number.isSafeInteger(v.total)||v.total<0||v.total>100000||levels.some(k=>!Number.isSafeInteger(v[k])||v[k]<0)||levels.reduce((n,k)=>n+v[k],0)!==v.total)throw Error("Incomplete or inconsistent npm audit counts.");
    const total = num(v.total);
    return {
      kind: "npm-audit",
      label: "npm audit report",
      importedAt: Date.now(),
      commitSha: typeof data.commitSha === "string" && /^[a-f0-9]{7,40}$/i.test(data.commitSha) ? data.commitSha : null,
      vulnerabilities: {
        critical: num(v.critical),
        high: num(v.high),
        moderate: num(v.moderate),
        low: num(v.low),
        info: num(v.info),
        total,
      },
      dependenciesCount: num(data.metadata?.dependencies?.total),
    };
  }

  // Format 2: Generic authorized test/SAST/secret-scan summary
  const allowedCategories = new Set(["unit", "integration", "authentication", "authorization", "validation", "sast", "secrets", "ci", "api", "database"]);
  const rawSuites = Array.isArray(data.suites) ? data.suites : Array.isArray(data.tests) ? data.tests : [];
  if (rawSuites.length || typeof data.passed === "number" || typeof data.failed === "number") {
    const n = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Math.min(100000, Math.floor(Number(x))) : 0);
    if(rawSuites.length>100)throw Error("Import a summary with 100 suites or fewer.");
    for(const suite of rawSuites.length?rawSuites:[data]){
      if(!suite||!["failed","passed"].some(k=>k in Object(suite))||["failed","passed","skipped"].some(k=>k in Object(suite)&&(!Number.isSafeInteger(suite[k])||suite[k]<0||suite[k]>100000)))throw Error("Invalid suite counts.");
    }
    const suites = rawSuites.map((s) => ({
      name: redactText(s?.name || s?.category || "Test suite", 60),
      category: allowedCategories.has(String(s?.category || "").toLowerCase()) ? String(s.category).toLowerCase() : "unit",
      passed: n(s?.passed),
      failed: n(s?.failed),
      skipped: n(s?.skipped),
    }));
    const passed = suites.length ? suites.reduce((a, s) => a + s.passed, 0) : n(data.passed);
    const failed = suites.length ? suites.reduce((a, s) => a + s.failed, 0) : n(data.failed);
    const skipped = suites.length ? suites.reduce((a, s) => a + s.skipped, 0) : n(data.skipped);
    if (suites.length && Object.entries({passed,failed,skipped}).some(([key,count])=>key in data && data[key]!==count)) {
      throw Error("Test totals disagree with suite counts.");
    }
    return {
      kind: "test-report",
      label: redactText(data.label || "Security test summary", 80),
      importedAt: Date.now(),
      commitSha: typeof data.commitSha === "string" && /^[a-f0-9]{7,40}$/i.test(data.commitSha) ? data.commitSha : null,
      passed,
      failed,
      skipped,
      suites,
    };
  }

  throw Error("Unsupported report format. Import an `npm audit --json` file or a summary JSON with { passed, failed, skipped, suites }.");
}

/* ------------------ Metric Calculators (Strict Evidence Rules) ------------------ */

export function computeSecurityMetrics(checks = []) {
  const counts = {
    total: checks.length,
    passed: 0,
    failed: 0,
    warning: 0,
    informational: 0,
    unverified: 0,
    notApplicable: 0,
    notTested: 0,
    error: 0,
    stale: 0,
  };
  let applicable = 0;
  let verifiedApplicable = 0;
  let testedChecks = 0;

  for (const c of checks) {
    const meta = STATUS_META[c.status] || STATUS_META.UNVERIFIED;
    if (c.status === "PASSED") counts.passed++;
    else if (c.status === "FAILED") counts.failed++;
    else if (c.status === "WARNING") counts.warning++;
    else if (c.status === "INFORMATIONAL") counts.informational++;
    else if (c.status === "UNVERIFIED") counts.unverified++;
    else if (c.status === "NOT_APPLICABLE") counts.notApplicable++;
    else if (c.status === "NOT_TESTED") counts.notTested++;
    else if (c.status === "ERROR") counts.error++;
    else if (c.status === "STALE") counts.stale++;

    if (meta.applicable && c.status!=="INFORMATIONAL") {
      applicable++;
      if (meta.verified) verifiedApplicable++;
      if (c.isTest && ["PASSED", "FAILED", "WARNING"].includes(c.status)) testedChecks++;
    }
  }

  const decided = counts.passed + counts.failed;
  const verifiedPassRate = decided > 0 ? Math.round((counts.passed / decided) * 100) : null;
  const evidenceCoverage = applicable > 0 ? Math.round((verifiedApplicable / applicable) * 100) : null;
  const testCoverage = applicable > 0 && testedChecks > 0 ? Math.round((testedChecks / applicable) * 100) : null;
  const missingCount = counts.unverified + counts.notTested;
  const reviewCount = counts.warning + counts.failed + counts.stale;

  return {
    counts,
    applicable,
    verifiedApplicable,
    testedChecks,
    verifiedPassRate,
    evidenceCoverage,
    testCoverage,
    missingCount,
    reviewCount,
  };
}

function summarizeCategoryStatus(checks = []) {
  const m = computeSecurityMetrics(checks);
  if (m.counts.failed > 0) return "FAILED";
  if (m.counts.error > 0) return "ERROR";
  if (m.counts.stale > 0) return "STALE";
  if (m.counts.warning > 0) return "WARNING";
  if (m.counts.unverified || m.counts.notTested) return m.counts.unverified?"UNVERIFIED":"NOT_TESTED";
  if (m.counts.passed > 0) return "PASSED";
  if (m.counts.informational > 0) return "INFORMATIONAL";
  if (m.counts.notApplicable === m.counts.total && m.counts.total > 0) return "NOT_APPLICABLE";
  if (m.counts.notTested > 0 && m.counts.unverified === 0) return "NOT_TESTED";
  return "UNVERIFIED";
}

/* ------------------ 12 Defensive Review Category Builders ------------------ */

export function analyzeSecurityPosture({
  project = {},
  code = {},
  treeFiles = [],
  page = null,
  securityHeaders = null,
  sslInfo = null,
  network = [],
  events = [],
  monitors = [],
  deep = null,
  importedReports = [],
  previousCommitSha = null,
  sourceMode = "unknown", // "github" | "local" | "url-only" | "unknown"
  serverLibraries = [],
} = {}) {
  const now = Date.now();
  const repo = collectRepoSignals(code, treeFiles);
  const currentCommit = repo.commitSha || null;
  const isSourceStale = Boolean(previousCommitSha && currentCommit && previousCommitSha !== currentCommit);
  const auditReport = importedReports.find((r) => r?.kind === "npm-audit") || null;
  const importedTests = importedReports.filter(r=>r?.kind==="test-report");
  const testReports = importedTests.filter(r=>revisionState(r.commitSha,currentCommit)!=="Different revision");
  const headerChecks = Array.isArray(securityHeaders?.checks) ? securityHeaders.checks : [];
  const pageAt = page?.observedAt || null;
  const checksByCategory = new Map();

  const pushChecks = (categoryId, items) => checksByCategory.set(categoryId, items);

  // 01. Code Review
  {
    const list = [];
    if (!repo.loaded) {
      list.push(
        makeCheck({
          id: "code-index-status",
          category: "code-review",
          title: "Static repository review",
          status: "UNVERIFIED",
          evidenceType: "repository",
          evidence: ["No repository or local folder snapshot has been loaded."],
          expected: "Load an authorized repository or local folder snapshot to inspect architecture and conventions.",
          recorded: "No source files available.",
          recommendations: ["Connect a GitHub repository or import a local folder snapshot in Source & Mindmap."],
          verificationSteps: ["Reload Security Analysis after source metadata finishes syncing."],
        }),
      );
    } else {
      const partial = repo.truncated || (repo.filesEligible != null && repo.filesRead < repo.filesEligible);
      list.push(
        makeCheck({
          id: "code-coverage",
          category: "code-review",
          title: "Static review coverage",
          status: partial ? "INFORMATIONAL" : "PASSED",
          confidence: "High",
          evidenceType: "repository",
          evidence: [
            `${repo.filesRead} file(s) read${repo.filesEligible != null ? ` of ${repo.filesEligible} eligible` : ""}${repo.skipped ? ` · ${repo.skipped} skipped` : ""}`,
            repo.framework ? `Detected framework: ${repo.framework}` : "Framework not conclusively identified",
            partial ? "Partial scan — not every file in the repository was inspected." : "All eligible scanned files processed.",
          ],
          expected: "Explicit coverage disclosure with source revision attached.",
          recorded: `${repo.filesRead}${repo.filesEligible != null ? `/${repo.filesEligible}` : ""} files · ${sourceMode === "local" ? "local snapshot" : repo.commitSha ? repo.commitSha.slice(0, 7) : "no commit SHA"}`,
          commitSha: currentCommit,
          measuredAt: now,
          verifiedAt: partial ? null : now,
          isStale: isSourceStale,
          recommendations: partial ? ["Review unindexed routes, controllers, or skipped oversized files manually before sign-off."] : [],
          verificationSteps: ["Confirm the analyzed commit SHA matches the target branch revision."],
        }),
      );
      list.push(
        makeCheck({
          id: "code-error-handling",
          category: "code-review",
          title: "Defensive error handling notes",
          status: repo.notes.length > 0 ? "WARNING" : "UNVERIFIED",
          severity: repo.notes.length > 0 ? "medium" : null,
          confidence: repo.notes.length > 0 ? "Medium" : null,
          evidenceType: "static-analysis",
          evidence: repo.notes.length
            ? repo.notes.slice(0, 4).map((n) => `${n.file}:${n.line} — ${n.message}`)
            : ["No empty catch blocks matched in scanned files; runtime error handling behavior is not verified statically."],
          expected: "Structured error handling without silent failure swallowing.",
          recorded: repo.notes.length ? `${repo.notes.length} static review note(s)` : "No static matches",
          sourceReferences: repo.notes.slice(0, 4).map((n) => safeRef(n.file, n.line, n.message)),
          commitSha: currentCommit,
          measuredAt: now,
          isStale: isSourceStale,
          recommendations: repo.notes.length
            ? ["Handle caught errors explicitly: log a sanitized event and return a safe error response."]
            : ["Verify global error handlers return sanitized messages without stack traces in production."],
          verificationSteps: ["Inspect flagged lines in CodeMirror 6 and trigger a controlled failure test."],
        }),
      );
      list.push(
        makeCheck({
          id: "code-architecture",
          category: "code-review",
          title: "Routes & handler declarations",
          status: "INFORMATIONAL",
          evidenceType: "static-analysis",
          evidence: [
            `${repo.routes.length} static route declaration(s) indexed`,
            `${repo.middleware.length} app/router middleware registration(s) indexed`,
            "Runtime execution order and conditional guards are not proven from static declarations.",
          ],
          expected: "Clear separation between routing, validation, authorization, and error handling.",
          recorded: `${repo.routes.length} routes · ${repo.middleware.length} middleware refs`,
          sourceReferences: repo.routes.slice(0, 3).map((r) => safeRef(r.file, r.line, `${r.method} ${r.path}`)),
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: ["Use Source & Mindmap to verify route handlers enforce expected guards."],
          verificationSteps: ["Confirm each route matches documented API requirements."],
        }),
      );
      const codeOnlySignals = repo.securitySignals.filter((s) => !["cookie-no-flags", "wildcard-cors"].includes(s.id));
      if (codeOnlySignals.length > 0) {
        const hasHigh = codeOnlySignals.some((s) => s.severity === "high");
        list.push(
          makeCheck({
            id: "code-sec-patterns",
            category: "code-review",
            title: "Risky code patterns scan",
            status: "WARNING",
            severity: hasHigh ? "high" : "medium",
            confidence: "Medium",
            evidenceType: "static-analysis",
            evidence: codeOnlySignals.slice(0, 5).map((s) => `${s.file}:${s.line} — ${s.label}`),
            expected: "No unsafe HTML injection, eval, dynamic SQL interpolation, weak hashing, or plain HTTP external URLs.",
            recorded: `${codeOnlySignals.length} pattern(s) flagged`,
            sourceReferences: codeOnlySignals.slice(0, 5).map((s) => safeRef(s.file, s.line, s.label)),
            commitSha: currentCommit,
            measuredAt: now,
            isStale: isSourceStale,
            recommendations: [
              "Replace raw HTML injection or eval with safe rendering and parameterized APIs.",
              "Use SHA-256+ and crypto.randomBytes()/randomUUID() for security-sensitive hashes and tokens.",
              "Switch hardcoded external http:// links to https://.",
            ],
            verificationSteps: ["Inspect each highlighted line in code preview and confirm whether input is untrusted."],
          }),
        );
      } else if (repo.loaded) {
        list.push(
          makeCheck({
            id: "code-sec-patterns",
            category: "code-review",
            title: "Risky code patterns scan",
            status: "PASSED",
            confidence: "Medium",
            evidenceType: "static-analysis",
            evidence: [
              `Scanned ${repo.filesRead} file(s): no innerHTML, eval, dynamic SQL interpolation, MD5/SHA-1, or weak random token patterns matched.`,
            ],
            expected: "No common risky coding patterns in scanned source files.",
            recorded: "0 patterns matched",
            commitSha: currentCommit,
            measuredAt: now,
            verifiedAt: now,
            isStale: isSourceStale,
          }),
        );
      }
    }
    pushChecks("code-review", list);
  }

  // 02. Dependencies
  {
    const list = [];
    if (!repo.loaded || repo.packages.length === 0) {
      list.push(
        makeCheck({
          id: "deps-manifest",
          category: "dependencies",
          title: "Manifest & lockfile inventory",
          status: "UNVERIFIED",
          evidenceType: "manifest",
          evidence: ["No package.json declarations are currently loaded."],
          expected: "Package manifests and lockfiles inspected alongside an SCA report.",
          recorded: "Not loaded",
          recommendations: ["Load a repository containing package.json, or import an `npm audit --json` report."],
          verificationSteps: ["Run `npm audit --json` locally and import the sanitized output."],
        }),
      );
    } else {
      const lockfiles = repo.manifests.filter((m) => !m.endsWith("package.json"));
      const importedMatches = repo.packages.filter((p) => repo.importedPkgs.has(p.name.toLowerCase()));
      list.push(
        makeCheck({
          id: "deps-ecosystem",
          category: "dependencies",
          title: "Declared vs imported packages",
          status: "INFORMATIONAL",
          evidenceType: "manifest",
          evidence: [
            `${repo.packages.length} declared package(s) (${repo.packages.filter((p) => !p.dev).length} runtime, ${repo.packages.filter((p) => p.dev).length} dev)`,
            `${importedMatches.length} declared package(s) matched static imports in scanned files`,
            lockfiles.length ? `Lockfile(s) present in tree: ${lockfiles.join(", ")}` : "No lockfile detected in indexed tree paths",
            "Installed state (node_modules) is not verified from manifest declarations alone.",
          ],
          expected: "Declared dependencies match lockfiles and active imports; ecosystem-appropriate controls.",
          recorded: `${repo.packages.length} declared · ${importedMatches.length} imported · installed unverified`,
          sourceReferences: repo.manifests
            .slice()
            .sort((a, b) => Number(a.endsWith("package.json")) - Number(b.endsWith("package.json")))
            .reverse()
            .slice(0, 3)
            .map((m) => safeRef(m, null, "Manifest")),
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: repo.isNext
            ? ["Next.js uses built-in header/config controls in next.config — do not add Express middleware unnecessarily."]
            : ["Keep lockfiles committed and avoid unused dependencies."],
          verificationSteps: ["Verify `npm ci` / frozen-lockfile installs cleanly in CI."],
        }),
      );
    }
    if (auditReport) {
      const v = auditReport.vulnerabilities;
      const highCrit = v.critical + v.high;
      const anyVuln = v.total > 0;
      const stale = revisionState(auditReport.commitSha,currentCommit)==="Different revision";
      list.push(
        makeCheck({
          id: "deps-sca-audit",
          category: "dependencies",
          title: "Imported dependency audit (npm audit)",
          status: highCrit > 0 ? "FAILED" : anyVuln ? "WARNING" : "PASSED",
          severity: v.critical > 0 ? "critical" : v.high > 0 ? "high" : anyVuln ? "medium" : null,
          confidence: "High",
          evidenceType: "test-report",
          isTest: true,
          isStale: stale,
          evidence: [
            `Critical: ${v.critical} · High: ${v.high} · Moderate: ${v.moderate} · Low: ${v.low} · Total: ${v.total}`,
            `Imported ${new Date(auditReport.importedAt).toLocaleString()}`,
          ],
          expected: "Zero critical or high known advisories in runtime dependencies.",
          recorded: `${v.total} advisory count (${highCrit} critical/high)`,
          commitSha: auditReport.commitSha,
          measuredAt: auditReport.importedAt,
          verifiedAt: auditReport.importedAt,
          recommendations: highCrit > 0
            ? ["Update affected packages with tested patch/minor releases and re-run `npm audit --json`."]
            : anyVuln
              ? ["Review remaining moderate/low advisories for runtime reachability."]
              : [],
          verificationSteps: ["Re-run `npm audit --omit=dev --json` after updating lockfiles and verify regression tests pass."],
        }),
      );
    } else {
      list.push(
        makeCheck({
          id: "deps-sca-audit",
          category: "dependencies",
          title: "Software composition audit (SCA)",
          status: "NOT_TESTED",
          evidenceType: "test-report",
          evidence: ["No dependency vulnerability report (such as `npm audit --json`) has been imported."],
          expected: "Current dependency audit report verifying known CVE exposure.",
          recorded: "Not tested",
          recommendations: ["Run `npm audit --json` in your own environment and import the JSON file here."],
          verificationSteps: ["Confirm imported report commit matches the current repository revision."],
        }),
      );
    }
    pushChecks("dependencies", list);
  }

  // 03. Credentials (Strict Privacy — never exposes values)
  {
    const list = [];
    const poweredBy = page?.security?.poweredBy;
    const hasSecretReport = testReports.some((r) => r.suites?.some((s) => s.category === "secrets"));
    list.push(
      makeCheck({
        id: "cred-exposure",
        category: "credentials",
        title: "Credential exposure verification",
        status: repo.sensitivePathCount > 0 ? "WARNING" : hasSecretReport ? "INFORMATIONAL" : "UNVERIFIED",
        severity: repo.sensitivePathCount > 0 ? "high" : null,
        confidence: repo.sensitivePathCount > 0 ? "Medium" : null,
        evidenceType: "policy",
        evidence: [
          repo.sensitivePathCount > 0
            ? `${repo.sensitivePathCount} potential env/key filename(s) detected in repository tree listing (contents NOT read or displayed).`
            : "Credential exposure has not been verified.",
          "WingOS never reads, displays, or transmits secret values, API keys, tokens, or connection strings.",
        ],
        expected: "Secrets excluded from version control, rotated periodically, and scanned automatically.",
        recorded: repo.sensitivePathCount > 0 ? `${repo.sensitivePathCount} flagged path(s)` : "Exposure not verified",
        recommendations: [
          "Ensure `.env*` (except `.env.example`), `*.pem`, and private keys are listed in `.gitignore`.",
          "Enable GitHub secret scanning / push protection or run an authorized local scanner.",
          "Rotate any credential that may have been committed historically.",
        ],
        verificationSteps: ["Run secret scanning against git history and verify no real values exist in committed files."],
      }),
    );
    if (page?.security) {
      list.push(
        makeCheck({
          id: "cred-header-leak",
          category: "credentials",
          title: "Server signature disclosure",
          status: poweredBy ? "WARNING" : "PASSED",
          severity: poweredBy ? "low" : null,
          confidence: "High",
          evidenceType: "runtime",
          evidence: [poweredBy ? `X-Powered-By header disclosed: ${redactText(poweredBy, 80)}` : "No X-Powered-By response header observed."],
          expected: "Suppress unnecessary backend version/framework signatures in HTTP responses.",
          recorded: poweredBy ? redactText(poweredBy, 60) : "Hidden",
          measuredAt: pageAt,
          verifiedAt: pageAt,
          recommendations: poweredBy ? ["Disable `x-powered-by` in server or framework configuration."] : [],
          verificationSteps: ["Re-run website analysis and inspect HTTP response headers."],
        }),
      );
    }
    const cookieSignals = repo.securitySignals.filter((s) => s.id === "cookie-no-flags");
    if (cookieSignals.length > 0) {
      list.push(
        makeCheck({
          id: "cred-cookie-flags",
          category: "credentials",
          title: "Cookie safety flags",
          status: "WARNING",
          severity: "medium",
          confidence: "Medium",
          evidenceType: "static-analysis",
          evidence: cookieSignals.slice(0, 4).map((s) => `${s.file}:${s.line} — ${s.label}`),
          expected: "Auth/session cookies set HttpOnly, Secure, and SameSite=Lax or Strict.",
          recorded: `${cookieSignals.length} cookie setter(s) to confirm`,
          sourceReferences: cookieSignals.slice(0, 4).map((s) => safeRef(s.file, s.line, "Cookie setter")),
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: ["Confirm session cookies set `httpOnly: true`, `secure: true` (prod), and `sameSite: 'lax'`."],
          verificationSteps: ["Inspect Set-Cookie headers after login in DevTools."],
        }),
      );
    }
    pushChecks("credentials", list);
  }

  // 04. Authentication
  {
    const authPkgs = repo.hasPkg(["better-auth", "next-auth", "passport", "jsonwebtoken", "jose", "bcrypt", "bcryptjs", "argon2", "@clerk/nextjs", "@supabase/supabase-js", "firebase-admin"]);
    const authTestSuites = testReports.flatMap((r) => (r.suites || []).filter((s) => s.category === "authentication"));
    const authPassed = authTestSuites.reduce((a, s) => a + s.passed, 0);
    const authFailed = authTestSuites.reduce((a, s) => a + s.failed, 0);
    const list = [
      makeCheck({
        id: "auth-declared",
        category: "authentication",
        title: "Declared authentication architecture",
        status: authPkgs.length || repo.authRoutes.length ? "INFORMATIONAL" : "UNVERIFIED",
        evidenceType: "configuration",
        evidence: [
          authPkgs.length ? `Declared auth-related package(s): ${authPkgs.join(", ")}` : "No recognized auth package declared in loaded manifests.",
          repo.authRoutes.length ? `${repo.authRoutes.length} route(s) match auth path patterns` : "No auth route patterns matched.",
          "Library presence does NOT prove authentication, hashing, MFA, or session expiry are correctly enforced.",
        ],
        expected: "Documented login, logout, session expiration, password hashing, and token rotation controls.",
        recorded: authPkgs.length ? authPkgs.map((p) => {
          const st = repo.getPkgState(p);
          return `${p} (${st.imported ? "imported" : "declared"})`;
        }).join(", ") : "Unverified",
        sourceReferences: repo.authRoutes.slice(0, 3).map((r) => safeRef(r.file, r.line, `${r.method} ${r.path}`)),
        commitSha: currentCommit,
        measuredAt: now,
        recommendations: [
          "Use HttpOnly, Secure, SameSite cookies for session tokens and verify server-side revocation on logout.",
          "Apply rate limiting and generic failure messages on login, OTP, and password-reset endpoints.",
        ],
        verificationSteps: ["Run automated auth tests covering invalid credentials, expired sessions, and logout."],
      }),
      makeCheck({
        id: "auth-behavior-tests",
        category: "authentication",
        title: "Authentication behavior verification",
        status: authTestSuites.length ? (authFailed > 0 ? "FAILED" : authPassed > 0 ? "PASSED" : "NOT_TESTED") : "NOT_TESTED",
        severity: authFailed > 0 ? "high" : null,
        evidenceType: "test-report",
        isTest: true,
        evidence: authTestSuites.length
          ? [`Imported auth suites: ${authPassed} passed · ${authFailed} failed.`]
          : ["No authorized authentication test report imported."],
        expected: "Passing tests for session expiry, password hashing, verification, and invalid tokens.",
        recorded: authTestSuites.length ? `${authPassed}/${authPassed + authFailed} passed` : "Not tested",
        measuredAt: authTestSuites.length ? now : null,
        verifiedAt: authTestSuites.length && authFailed === 0 && authPassed > 0 ? now : null,
        recommendations: ["Add integration tests for expired sessions, invalid tokens, and unauthorized resets."],
        verificationSteps: ["Import updated test summary JSON after CI execution."],
      }),
    ];
    pushChecks("authentication", list);
  }

  // 05. Authorization & Access Control
  {
    const authzSuites = testReports.flatMap((r) => (r.suites || []).filter((s) => s.category === "authorization"));
    const authzPass = authzSuites.reduce((a, s) => a + s.passed, 0);
    const authzFail = authzSuites.reduce((a, s) => a + s.failed, 0);
    const list = [
      makeCheck({
        id: "authz-routes",
        category: "authorization",
        title: "Route & role access-control review",
        status: "UNVERIFIED",
        evidenceType: "configuration",
        evidence: [
          repo.adminRoutes.length
            ? `${repo.adminRoutes.length} route(s) match admin/role/internal path patterns (requires policy confirmation).`
            : "No admin/role route patterns detected in scanned files.",
          "Routes are NOT assumed protected based on filename, folder, or middleware name alone.",
        ],
        expected: "Public vs protected routes documented with server-side role and object-ownership checks.",
        recorded: "Policy & ownership enforcement unverified",
        sourceReferences: repo.adminRoutes.slice(0, 3).map((r) => safeRef(r.file, r.line, `${r.method} ${r.path}`)),
        commitSha: currentCommit,
        measuredAt: now,
        recommendations: [
          "Verify every protected mutation checks both authenticated identity and resource ownership.",
          "Explicitly document which routes are intentionally public vs role-restricted.",
        ],
        verificationSteps: ["Run negative authorization tests (user A accessing user B's resource must return 403/404)."],
      }),
      makeCheck({
        id: "authz-tests",
        category: "authorization",
        title: "Access-control test results",
        status: authzSuites.length ? (authzFail > 0 ? "FAILED" : authzPass > 0 ? "PASSED" : "NOT_TESTED") : "NOT_TESTED",
        severity: authzFail > 0 ? "critical" : null,
        evidenceType: "test-report",
        isTest: true,
        evidence: authzSuites.length
          ? [`Imported authorization tests: ${authzPass} passed · ${authzFail} failed.`]
          : ["No authorized access-control test report imported."],
        expected: "Verified deny-by-default test coverage for cross-tenant and admin endpoints.",
        recorded: authzSuites.length ? `${authzPass}/${authzPass + authzFail} passed` : "Not tested",
        recommendations: ["Add cross-user isolation and privilege-escalation tests to CI."],
        verificationSteps: ["Import test results showing expected vs recorded authorization status."],
      }),
    ];
    pushChecks("authorization", list);
  }

  // 06. Input Validation
  {
    const valPkgs = repo.hasPkg(["zod", "joi", "yup", "ajv", "express-validator", "valibot", "class-validator"]);
    const valSuites = testReports.flatMap((r) => (r.suites || []).filter((s) => s.category === "validation"));
    const valPass = valSuites.reduce((a, s) => a + s.passed, 0);
    const valFail = valSuites.reduce((a, s) => a + s.failed, 0);
    pushChecks("input-validation", [
      makeCheck({
        id: "val-schemas",
        category: "input-validation",
        title: "Schema & request validation libraries",
        status: valPkgs.length ? "INFORMATIONAL" : "UNVERIFIED",
        evidenceType: "configuration",
        evidence: valPkgs.length
          ? valPkgs.map((p) => {
              const st = repo.getPkgState(p);
              return `${p} ${st.version || ""} — declared${st.imported ? " & imported" : " (import not observed in scanned slice)"}`;
            })
          : ["No recognized schema validation library (Zod, Joi, Yup, AJV, etc.) declared in loaded manifests."],
        expected: "Consistent server-side validation for body, query, params, and file uploads.",
        recorded: valPkgs.length ? valPkgs.join(", ") : "Unverified",
        commitSha: currentCommit,
        measuredAt: now,
        recommendations: valPkgs.length
          ? [`Reuse ${valPkgs[0]} consistently across request handlers instead of adding competing validators.`]
          : ["Adopt one schema validator suited to your stack (e.g., Zod for JS/TS APIs) for server-side allow-list checks."],
        verificationSteps: ["Test malformed JSON, missing required fields, oversize payloads, and unexpected types."],
      }),
      makeCheck({
        id: "val-tests",
        category: "input-validation",
        title: "Validation test coverage",
        status: valSuites.length ? (valFail > 0 ? "FAILED" : valPass > 0 ? "PASSED" : "NOT_TESTED") : "NOT_TESTED",
        severity: valFail > 0 ? "medium" : null,
        evidenceType: "test-report",
        isTest: true,
        evidence: valSuites.length
          ? [`Imported validation tests: ${valPass} passed · ${valFail} failed.`]
          : ["No validation test report imported."],
        expected: "Negative tests covering invalid input rejection and upload limits.",
        recorded: valSuites.length ? `${valPass}/${valPass + valFail} passed` : "Not tested",
        recommendations: ["Include boundary and invalid-type tests in CI."],
        verificationSteps: ["Import validation suite summary after running tests."],
      }),
    ]);
  }

  // 07. API Security (reuses existing WingOS HTTP header checks + observed traffic)
  {
    const list = [];
    const apiHeaderIds = ["csp", "xfo", "xcto", "ref", "perm", "cors"];
    const relevantHeaders = headerChecks.filter((h) => apiHeaderIds.includes(h.id));
    if (relevantHeaders.length) {
      for (const h of relevantHeaders) {
        const isCorsWildcard = h.id === "cors" && !h.pass;
        list.push(
          makeCheck({
            id: `api-hdr-${h.id}`,
            category: "api-security",
            title: h.label,
            status: isCorsWildcard ? "WARNING" : h.pass ? "PASSED" : "WARNING",
            severity: isCorsWildcard ? "low" : h.pass ? null : h.severity || "medium",
            confidence: "High",
            evidenceType: "runtime",
            evidence: [h.detail || (h.pass ? "Present" : "Missing")],
            expected: h.id === "cors" ? "Explicit allowed origin unless response is intentionally public." : `Configured ${h.label} response header.`,
            recorded: h.detail || (h.pass ? "Present" : "Missing"),
            measuredAt: pageAt,
            verifiedAt: pageAt,
            recommendations: h.pass ? [] : [`Configure ${h.label} in ${repo.isNext ? "next.config headers()" : "your HTTP server or Helmet middleware"}.`],
            verificationSteps: ["Re-run website analysis and confirm the live HTTP response header."],
          }),
        );
      }
    } else {
      list.push(
        makeCheck({
          id: "api-headers-missing",
          category: "api-security",
          title: "HTTP security headers & CORS",
          status: "UNVERIFIED",
          evidenceType: "runtime",
          evidence: ["No HTTP header measurement recorded yet."],
          expected: "Measured CSP, frame protection, nosniff, Referrer-Policy, Permissions-Policy, and CORS headers.",
          recorded: "Not measured",
          recommendations: ["Run website analysis or Deep Security to measure public response headers."],
          verificationSteps: ["Inspect returned headers in Security or DevTools."],
        }),
      );
    }
    const apiPkgs = repo.hasPkg(["helmet", "cors", "express-rate-limit", "rate-limiter-flexible", "csurf"]);
    if (apiPkgs.length || repo.isExpress) {
      list.push(
        makeCheck({
          id: "api-middleware-state",
          category: "api-security",
          title: "API hardening packages & rate limits",
          status: "INFORMATIONAL",
          evidenceType: "configuration",
          evidence: [
            apiPkgs.length
              ? apiPkgs.map((p) => {
                  const st = repo.getPkgState(p);
                  return `${p}: declared${st.imported ? ", imported" : ""}${st.configured ? ", configured call found" : ""}`;
                }).join(" · ")
              : "No Helmet/CORS/rate-limit packages declared in Express project manifest.",
          ],
          expected: "Rate limiting, safe CORS policy, and request-size limits verified in runtime config.",
          recorded: apiPkgs.length ? `${apiPkgs.length} declared package(s)` : "Not declared",
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: ["Verify rate limits, body-size limits, and CSRF defenses match endpoint exposure."],
          verificationSteps: ["Verify 429/403 behavior with authorized API Testing requests."],
        }),
      );
    }
    const observedErrs = (Array.isArray(network) ? network : []).filter((r) => r?.corsError || r?.status >= 500 || r?.status === 401 || r?.status === 403);
    if (observedErrs.length) {
      list.push(
        makeCheck({
          id: "api-observed-errors",
          category: "api-security",
          title: "Observed API error & CORS telemetry",
          status: "INFORMATIONAL",
          evidenceType: "runtime",
          evidence: [
            `${observedErrs.length} captured request(s) returned 401/403/5xx or CORS errors.`,
            "401/403 can reflect working access controls; confirm expected behavior per route.",
          ],
          expected: "Protected routes return 401/403 appropriately; zero unintended 5xx leaks.",
          recorded: `${observedErrs.length} flagged capture(s)`,
          measuredAt: now,
          recommendations: ["Review captured responses in DevTools / API Testing to confirm safe error bodies."],
          verificationSteps: ["Inspect error responses without exposing stack traces or secrets."],
        }),
      );
    }

    const globalMwStr = repo.middleware.map((m) => String(m?.name || "").toLowerCase()).join(" ");
    const hasGlobalRateLimit = /ratelimit|limiter|throttle/i.test(globalMwStr);
    const hasGlobalHelmet = /helmet/i.test(globalMwStr);
    const hasGlobalAuth = /auth|session|passport|jwt/i.test(globalMwStr);
    const cspOk = headerChecks.find((h) => h.id === "csp")?.pass;
    const isHttpsOrigin = String(page?.url || project?.url || "").startsWith("https://");
    const netList = Array.isArray(network) ? network : [];

    const routeRows = [];
    const seenRoute = new Set();
    for (const r of repo.routes) {
      const key = `${r.method || "ANY"} ${r.path || "/"}`;
      if (seenRoute.has(key)) continue;
      seenRoute.add(key);
      const fg = repo.guardsByFile.get(r.file) || null;
      const matchingNet = netList.filter((n) => {
        try {
          const u = new URL(n.url || n.path || "/", "https://local.invalid");
          return (!n.method || r.method === "ANY" || n.method === r.method) && u.pathname === r.path;
        } catch {
          return false;
        }
      });
      const lastNet = matchingNet.at(-1) || null;
      const hasCorsErr = matchingNet.some((n) => n.corsError);
      const has5xx = matchingNet.some((n) => n.status >= 500);
      const authPresent = Boolean(fg?.auth || hasGlobalAuth);
      const valPresent = Boolean(fg?.validation);
      const rlPresent = Boolean(fg?.rateLimit || hasGlobalRateLimit);

      const reasons = [];
      if (isHttpsOrigin) reasons.push("HTTPS origin verified");
      else if (project?.url) reasons.push("Plain HTTP target");
      if (cspOk === true || hasGlobalHelmet) reasons.push("Security header protection observed");
      else if (cspOk === false) reasons.push("CSP header missing on origin");
      if (fg) {
        if (authPresent) reasons.push("Static auth/session guard detected in file");
        if (valPresent) reasons.push("Input schema validation detected in file");
        if (rlPresent) reasons.push("Rate-limiting guard detected");
        if (!authPresent && !valPresent) reasons.push("No auth or schema validation matched in handler file");
      } else {
        reasons.push("Handler-level guards not verified in static slice");
      }
      if (has5xx || hasCorsErr) reasons.push(has5xx ? "Observed 5xx response in captured traffic" : "CORS failure observed");
      else if (lastNet?.status) reasons.push(`Observed HTTP ${lastNet.status}`);
      reasons.push("Runtime auth/pentest not executed");

      let posture = "Unverified";
      if (has5xx || hasCorsErr || (project?.url && !isHttpsOrigin)) {
        posture = "Needs review";
      } else if (authPresent && valPresent && isHttpsOrigin) {
        posture = "Guarded (static)";
      } else if (lastNet?.status >= 200 && lastNet.status < 300) {
        posture = "HTTP success · authorization unverified";
      }

      routeRows.push({
        method: r.method || "ANY",
        path: r.path || "/",
        file: r.file || null,
        line: r.line || null,
        guards: fg,
        observedCalls: matchingNet.length,
        lastStatus: lastNet?.status || null,
        posture,
        why: reasons.join(" · "),
      });
    }

    // If no repo routes are loaded, include real API requests observed via HTTP/DevTools/API Testing
    if (!routeRows.length && netList.length) {
      for (const n of netList) {
        let p = "/";
        try {
          p = new URL(n.url || n.path || "/", "https://local.invalid").pathname;
        } catch {
          p = String(n.path || "/");
        }
        if (!/^\/api\/|json/i.test(p) && n.evidenceSource !== "API Testing") continue;
        const key = `${n.method || "GET"} ${p}`;
        if (seenRoute.has(key)) continue;
        seenRoute.add(key);
        const fail = Boolean(n.corsError || n.status >= 500 || !n.status);
        routeRows.push({
          method: n.method || "GET",
          path: p,
          file: null,
          line: null,
          guards: null,
          observedCalls: 1,
          lastStatus: n.status || null,
          posture: fail ? "Needs review" : "Observed (runtime only)",
          why: `${n.status ? `Observed HTTP ${n.status}` : "Unreadable/blocked response"} via ${n.evidenceSource || n.source || "network"} · source code not loaded`,
        });
      }
    }

    list.push(
      makeCheck({
        id: "api-endpoint-inventory",
        category: "api-security",
        title: `Discovered API routes (${routeRows.length})`,
        status: routeRows.some((r) => r.posture === "Needs review")
          ? "WARNING"
          : routeRows.length
            ? "INFORMATIONAL"
            : "UNVERIFIED",
        severity: routeRows.some((r) => r.posture === "Needs review") ? "medium" : null,
        evidenceType: routeRows.length && !repo.routes.length ? "runtime" : "static-analysis",
        evidence: routeRows.length
          ? routeRows.slice(0, 5).map((r) => `${r.method} ${r.path} — ${r.posture} (${r.why})`)
          : ["No API route declarations or API Testing captures recorded yet."],
        expected: "Every API route verified for transport security, input validation, auth/authz, and rate limits.",
        recorded: routeRows.length ? `${routeRows.length} endpoint(s) mapped` : "None indexed",
        sourceReferences: routeRows.filter((r) => r.file).slice(0, 4).map((r) => safeRef(r.file, r.line, `${r.method} ${r.path}`)),
        commitSha: currentCommit,
        measuredAt: now,
        recommendations: routeRows.length
          ? ["Verify each endpoint enforces authentication, object ownership, and schema validation on the server."]
          : ["Load repository source or capture endpoints in API Testing / DevTools to map route posture."],
        verificationSteps: ["Run negative auth (unauthenticated/wrong user) and invalid-payload tests per route."],
      }),
    );

    const corsCodeSignals = repo.securitySignals.filter((s) => s.id === "wildcard-cors");
    if (corsCodeSignals.length > 0) {
      list.push(
        makeCheck({
          id: "api-cors-code",
          category: "api-security",
          title: "Wildcard CORS rule in code",
          status: "WARNING",
          severity: "medium",
          confidence: "Medium",
          evidenceType: "static-analysis",
          evidence: corsCodeSignals.slice(0, 4).map((s) => `${s.file}:${s.line} — ${s.label}`),
          expected: "Restrict allowed origins to trusted domains for authenticated APIs.",
          recorded: `${corsCodeSignals.length} wildcard rule(s) found`,
          sourceReferences: corsCodeSignals.slice(0, 4).map((s) => safeRef(s.file, s.line, "Wildcard CORS")),
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: ["Replace `*` with an explicit origin allow-list on non-public endpoints."],
          verificationSteps: ["Test preflight requests from an untrusted origin."],
        }),
      );
    }
    if (page?.html && Array.isArray(page.html.externalScripts)) {
      const extScripts = page.html.externalScripts;
      const insecureExt = extScripts.filter((s) => /^http:\/\//i.test(String(s?.src || "")));
      const isHttpsSite = String(page?.url || project?.url || "").startsWith("https://");
      list.push(
        makeCheck({
          id: "api-external-scripts",
          category: "api-security",
          title: "Third-party & mixed-content scripts",
          status: insecureExt.length > 0 && isHttpsSite ? "WARNING" : extScripts.length > 0 ? "INFORMATIONAL" : "PASSED",
          severity: insecureExt.length > 0 && isHttpsSite ? "medium" : null,
          confidence: "High",
          evidenceType: "runtime",
          evidence: [
            insecureExt.length > 0 && isHttpsSite
              ? `${insecureExt.length} script(s) loaded over plain HTTP on an HTTPS page.`
              : extScripts.length > 0
                ? `${extScripts.length} external script tag(s) detected in initial HTML.`
                : "No external script tags found in initial HTML.",
          ],
          expected: "HTTPS-only scripts; keep third-party scripts minimal and trusted.",
          recorded: `${extScripts.length} script(s)${insecureExt.length ? ` · ${insecureExt.length} HTTP` : ""}`,
          measuredAt: pageAt || now,
          verifiedAt: insecureExt.length === 0 ? (pageAt || now) : null,
          recommendations: insecureExt.length > 0 ? ["Upgrade external script URLs to HTTPS to prevent mixed content."] : extScripts.length > 0 ? ["Review third-party script domains and allow only required hosts in CSP."] : [],
          verificationSteps: ["Check browser console for blocked mixed-content or CSP notices."],
        }),
      );
    }
    checksByCategory.set("api-endpoint-rows", routeRows.slice(0, 40));
    pushChecks("api-security", list);
  }

  // 08. Database Security
  {
    const dbPkgs = repo.hasPkg(["mongodb", "mongoose", "pg", "mysql", "mysql2", "redis", "ioredis", "prisma", "@prisma/client", "drizzle-orm", "sequelize", "sqlite3"]);
    pushChecks("database", [
      makeCheck({
        id: "db-declared-clients",
        category: "database",
        title: "Declared database clients",
        status: dbPkgs.length ? "INFORMATIONAL" : "UNVERIFIED",
        evidenceType: "configuration",
        evidence: dbPkgs.length
          ? [
              `Declared client(s): ${dbPkgs.join(", ")}`,
              "Database permissions, least-privilege roles, TLS, and backup policies cannot be inferred from package imports.",
            ]
          : ["No recognized database client declared in loaded manifests."],
        expected: "Least-privilege DB users, parameterized queries, TLS in transit, and verified backups.",
        recorded: dbPkgs.length ? dbPkgs.join(", ") : "Unverified",
        commitSha: currentCommit,
        measuredAt: now,
        recommendations: [
          "Use parameterized queries / strict ORM validation and avoid dynamic operator injection.",
          "Separate read/write/admin DB credentials and verify automated backup restoration.",
        ],
        verificationSteps: ["Review database provider RBAC, network allow-lists, and backup test logs outside WingOS."],
      }),
      makeCheck({
        id: "db-privileges-backups",
        category: "database",
        title: "Privilege separation & backup verification",
        status: "UNVERIFIED",
        evidenceType: "policy",
        evidence: ["WingOS does not request production DB credentials or inspect live user records."],
        expected: "Confirmed non-admin app role and tested backup/restore drill.",
        recorded: "Unverified",
        recommendations: ["Document backup schedule and verify tenant-scoped queries in integration tests."],
        verificationSteps: ["Run a restore drill on an isolated staging database."],
      }),
    ]);
  }

  // 09. Encryption & Transport Security (reuses existing sslInfo + HTTPS + HSTS)
  {
    const isHttps = String(page?.url || project?.url || "").startsWith("https://");
    const hstsCheck = headerChecks.find((h) => h.id === "hsts");
    const list = [];
    if (sslInfo?.applicable === false) {
      list.push(
        makeCheck({
          id: "enc-tls",
          category: "encryption",
          title: "TLS certificate health",
          status: "NOT_APPLICABLE",
          evidenceType: "runtime",
          evidence: [sslInfo.reason || "Target uses plain HTTP — no TLS certificate present."],
          expected: "HTTPS/TLS on public production endpoints.",
          recorded: "HTTP target (N/A)",
          measuredAt: pageAt || now,
        }),
      );
    } else if (sslInfo?.error) {
      list.push(
        makeCheck({
          id: "enc-tls",
          category: "encryption",
          title: "TLS certificate health",
          status: "ERROR",
          evidenceType: "runtime",
          evidence: [sslInfo.error],
          expected: "Valid, non-expired TLS certificate.",
          recorded: "TLS probe error",
          measuredAt: now,
          recommendations: ["Verify DNS, port 443 reachability, and retry Deep Security."],
          verificationSteps: ["Re-run TLS inspection and confirm handshake completes."],
        }),
      );
    } else if (sslInfo) {
      const expiringSoon = sslInfo.daysRemaining != null && sslInfo.daysRemaining < 14;
      list.push(
        makeCheck({
          id: "enc-tls",
          category: "encryption",
          title: "TLS certificate health",
          status: !sslInfo.valid ? "FAILED" : expiringSoon ? "WARNING" : "PASSED",
          severity: !sslInfo.valid ? "critical" : expiringSoon ? "medium" : null,
          confidence: "High",
          evidenceType: "runtime",
          evidence: [
            `Protocol: ${sslInfo.protocol || "Unknown"} · Issuer: ${sslInfo.issuer || "Unknown"}`,
            sslInfo.daysRemaining != null ? `${sslInfo.daysRemaining} day(s) remaining` : "Expiry not reported",
            "Note: Valid TLS protects transport only — it does not prove full application security.",
          ],
          expected: "Valid TLS 1.2+/1.3 certificate with >14 days remaining.",
          recorded: sslInfo.valid ? `Valid (${sslInfo.protocol || "TLS"})` : "Invalid / expired",
          measuredAt: pageAt || now,
          verifiedAt: pageAt || now,
          recommendations: !sslInfo.valid ? ["Renew or repair the TLS certificate chain immediately."] : expiringSoon ? ["Verify automated certificate renewal before expiry."] : [],
          verificationSteps: ["Re-run Deep Security to confirm updated expiry and protocol."],
        }),
      );
    } else {
      list.push(
        makeCheck({
          id: "enc-tls",
          category: "encryption",
          title: "TLS certificate health",
          status: "UNVERIFIED",
          evidenceType: "runtime",
          evidence: ["No TLS handshake measurement recorded yet."],
          expected: "Valid TLS certificate on HTTPS targets.",
          recorded: "Not measured",
          recommendations: ["Run website analysis or Deep Security to measure TLS."],
          verificationSteps: ["Verify HTTPS protocol, issuer, and expiry date."],
        }),
      );
    }
    if (isHttps && hstsCheck) {
      list.push(
        makeCheck({
          id: "enc-hsts",
          category: "encryption",
          title: "Strict-Transport-Security (HSTS)",
          status: hstsCheck.pass ? "PASSED" : "WARNING",
          severity: hstsCheck.pass ? null : "medium",
          confidence: "High",
          evidenceType: "runtime",
          evidence: [hstsCheck.detail || (hstsCheck.pass ? "HSTS present" : "Missing on HTTPS")],
          expected: "HSTS header instructing browsers to enforce HTTPS.",
          recorded: hstsCheck.detail || "Missing",
          measuredAt: pageAt,
          verifiedAt: pageAt,
          recommendations: hstsCheck.pass ? [] : ["Add Strict-Transport-Security header with an appropriate max-age."],
          verificationSteps: ["Re-run website analysis and confirm HSTS response header."],
        }),
      );
    }
    if (sslInfo?.applicable !== false && sslInfo?.valid && sslInfo?.daysRemaining != null) {
      const days = sslInfo.daysRemaining;
      list.push(
        makeCheck({
          id: "enc-tls-expiry",
          category: "encryption",
          title: "Certificate renewal window",
          status: days < 14 ? "WARNING" : "PASSED",
          severity: days < 14 ? "medium" : null,
          confidence: "High",
          evidenceType: "runtime",
          evidence: [`Certificate expires in ${days} day(s)${sslInfo.issuer ? ` (issuer: ${sslInfo.issuer})` : ""}.`],
          expected: "Keep SSL/TLS certificates valid with automated renewal (>14 days left).",
          recorded: `${days} day(s) remaining`,
          measuredAt: pageAt || now,
          verifiedAt: pageAt || now,
          recommendations: days < 14 ? ["Renew certificate soon or verify auto-renewal on your host."] : [],
        }),
      );
    }
    pushChecks("encryption", list);
  }

  // 10. Configuration Security
  {
    const hasGitignore = repo.paths.some((p) => /(?:^|\/)\.gitignore$/.test(p));
    const hasFrameworkCfg = repo.configFiles.filter((p) => !p.endsWith(".gitignore"));
    pushChecks("configuration", [
      makeCheck({
        id: "cfg-env-hygiene",
        category: "configuration",
        title: "Repository & environment configuration",
        status: repo.loaded ? (hasGitignore ? "INFORMATIONAL" : "WARNING") : "UNVERIFIED",
        severity: repo.loaded && !hasGitignore ? "low" : null,
        evidenceType: "configuration",
        evidence: repo.loaded
          ? [
              `Active project environment tag: ${project?.envType || "local"}`,
              hasGitignore ? ".gitignore detected in repository tree" : "No .gitignore file observed in indexed tree paths",
              hasFrameworkCfg.length ? `Config file(s): ${hasFrameworkCfg.slice(0, 4).join(", ")}` : "No recognized build/deploy config files indexed",
              "Repository configuration is NOT guaranteed to match the live deployed production environment.",
            ]
          : ["Load a repository or folder snapshot to inspect config hygiene."],
        expected: "Clear separation between development, staging, and production settings.",
        recorded: repo.loaded ? `${hasFrameworkCfg.length} config file(s) · .gitignore ${hasGitignore ? "present" : "unconfirmed"}` : "Unverified",
        sourceReferences: hasFrameworkCfg.slice(0, 3).map((f) => safeRef(f, null, "Config reference")),
        commitSha: currentCommit,
        measuredAt: now,
        recommendations: [
          "Separate dev/staging/prod environment variables and confirm debug flags are disabled in production.",
          "Verify deployed revision matches the analyzed Git commit before closing configuration reviews.",
        ],
        verificationSteps: ["Compare repository config against hosting provider environment settings."],
      }),
    ]);
  }

  // 11. Logging & Monitoring (strictly real observed stack, monitors, HTTP TTFB & captured errors)
  {
    const obsPkgs = repo.hasPkg(["@sentry/nextjs", "@sentry/node", "@sentry/react", "winston", "pino", "morgan", "@opentelemetry/api", "@opentelemetry/sdk-node", "dd-trace"]);
    const monitorList = Array.isArray(monitors) ? monitors : [];
    const monitorCount = monitorList.length;
    const latestMon = monitorList[0] || null;
    const monChecks = [
      makeCheck({
        id: "mon-stack",
        category: "monitoring",
        title: "Logging, uptime & error-tracking stack",
        status: obsPkgs.length || monitorCount > 0 ? "INFORMATIONAL" : "UNVERIFIED",
        evidenceType: "configuration",
        evidence: [
          obsPkgs.length ? `Declared observability package(s): ${obsPkgs.join(", ")}` : "No logging/tracing SDK (Sentry, Winston, Pino, OpenTelemetry) declared in package.json.",
          monitorCount
            ? `${monitorCount} WingOS uptime check(s) recorded${latestMon?.httpStatus ? ` · latest HTTP ${latestMon.httpStatus}` : ""}${latestMon?.ttfbMs != null ? ` (${latestMon.ttfbMs} ms TTFB)` : ""}`
            : "No WingOS uptime monitor samples recorded yet.",
          page?.status ? `Latest origin HTTP check: HTTP ${page.status}${page.ms != null ? ` (${page.ms} ms)` : ""}` : null,
          "Raw production logs and private user payloads are never forwarded to Wing AI.",
        ],
        expected: "Structured auth/error logging with sensitive-data redaction and alerting.",
        recorded: `${obsPkgs.length} SDK(s) · ${monitorCount} uptime sample(s)`,
        commitSha: currentCommit,
        measuredAt: latestMon?.observedAt || latestMon?.created || pageAt || now,
        recommendations: ["Redact cookies, tokens, emails, and passwords before shipping logs to external sinks.", "Use Monitoring SDK to stream live heartbeats and runtime error telemetry."],
        verificationSteps: ["Trigger a controlled non-sensitive error in staging and verify secret redaction."],
      }),
    ];
    if (deep?.console) {
      const errorEvents = (Array.isArray(events) ? events : []).filter((e) => e?.level === "error" || ["error", "exception", "rejection"].includes(e?.kind)).length;
      monChecks.push(
        makeCheck({
          id: "mon-runtime-errors",
          category: "monitoring",
          title: "Observed browser console telemetry",
          status: errorEvents > 0 ? "WARNING" : "PASSED",
          severity: errorEvents > 0 ? "medium" : null,
          evidenceType: "runtime",
          evidence: [`${errorEvents} runtime console error(s) observed in browser capture (${new Date(deep.observedAt).toLocaleString()}).`],
          expected: "Zero unhandled runtime exceptions on core pages.",
          recorded: `${errorEvents} error(s)`,
          measuredAt: deep.observedAt || null,
          verifiedAt: deep.observedAt || null,
          recommendations: errorEvents > 0 ? ["Inspect sanitized console messages in DevTools and resolve unhandled exceptions."] : [],
          verificationSteps: ["Re-run browser capture in DevTools after deploying fixes."],
        }),
      );
    }
    if (deep?.accessibility?.available) {
      const viols = Array.isArray(deep.accessibility.violations) ? deep.accessibility.violations.length : 0;
      monChecks.push(
        makeCheck({
          id: "mon-a11y-runtime",
          category: "monitoring",
          title: "Page usability & accessibility check",
          status: viols > 0 ? "WARNING" : "PASSED",
          severity: viols > 0 ? "low" : null,
          evidenceType: "runtime",
          evidence: [`${viols} accessibility issue(s) found during browser capture.`],
          expected: "Zero critical accessibility or focus/label issues on public pages.",
          recorded: `${viols} issue(s)`,
          measuredAt: deep.observedAt || null,
          verifiedAt: deep.observedAt || null,
          recommendations: viols > 0 ? ["Fix flagged form labels, contrast, and ARIA roles in DevTools."] : [],
        }),
      );
    }
    pushChecks("monitoring", monChecks);
  }

  // 12. Security Testing & Coverage
  {
    const list = [];
    if (testReports.length) {
      // Category-specific suites already have their own checks.
      const remaining = testReports.flatMap(r=>r.suites?.length?r.suites.filter(s=>!["authentication","authorization","validation"].includes(s.category)):[r]);
      const totalPassed = remaining.reduce((a, r) => a + r.passed, 0);
      const totalFailed = remaining.reduce((a, r) => a + r.failed, 0);
      const totalSkipped = remaining.reduce((a, r) => a + r.skipped, 0);
      const last = testReports[0];
      list.push(
        makeCheck({
          id: "tests-imported-summary",
          category: "test-coverage",
          title: remaining.length?"Additional imported test results":"Imported suites counted in their categories",
          status: !remaining.length?"INFORMATIONAL":totalFailed>0?"FAILED":totalSkipped>0?"WARNING":totalPassed>0?"PASSED":"NOT_TESTED",
          severity: totalFailed > 0 ? "high" : null,
          confidence: "High",
          evidenceType: "test-report",
          isTest: true,
          evidence: [
            remaining.length ? `Passed: ${totalPassed} · Failed: ${totalFailed} · Skipped: ${totalSkipped}` : "See the individual test categories for counts.",
            `Latest import: ${new Date(last.importedAt).toLocaleString()}${last.commitSha ? ` · commit ${last.commitSha.slice(0, 7)}` : ""}`,
          ],
          expected: "Automated unit, integration, auth, authorization, and validation tests executed in CI.",
          recorded: remaining.length ? `${totalPassed} passed / ${totalFailed} failed / ${totalSkipped} skipped` : "Counted by category",
          commitSha: last.commitSha,
          measuredAt: last.importedAt,
          verifiedAt: last.importedAt,
          recommendations: totalFailed > 0 ? ["Resolve failing test cases and re-import updated CI results."] : [],
          verificationSteps: ["Confirm imported test report matches the latest repository commit."],
        }),
      );
    } else {
      list.push(
        makeCheck({
          id: "tests-imported-summary",
          category: "test-coverage",
          title: "Security test execution status",
          status: "NOT_TESTED",
          evidenceType: "test-report",
          evidence: [
            "Not tested.",
            repo.testFiles.length ? `${repo.testFiles.length} test file path(s) exist in repo tree, but no execution report is imported.` : "No test files observed in indexed tree paths.",
          ],
          expected: "Executed CI/local test results attached with commit SHA and timestamp.",
          recorded: "Not tested",
          sourceReferences: repo.testFiles.slice(0, 3).map((f) => safeRef(f, null, "Test file")),
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: ["Run your test suite and import the summary JSON (or `npm audit --json`) in Security Analysis."],
          verificationSteps: ["Confirm passed, failed, skipped counts match actual CI output."],
        }),
      );
    }
    if (repo.loaded) {
      list.push(
        makeCheck({
          id: "tests-ci-workflows",
          category: "test-coverage",
          title: "CI/CD workflow presence",
          status: repo.ciFiles.length ? "INFORMATIONAL" : "UNVERIFIED",
          evidenceType: "configuration",
          evidence: [
            repo.ciFiles.length
              ? `${repo.ciFiles.length} workflow file(s) found: ${repo.ciFiles.slice(0, 3).join(", ")}`
              : "No `.github/workflows/*.yml` files detected in indexed tree paths.",
          ],
          expected: "CI runs automated tests, linting, and dependency checks on every push.",
          recorded: repo.ciFiles.length ? `${repo.ciFiles.length} workflow(s)` : "Not observed",
          sourceReferences: repo.ciFiles.slice(0, 3).map((f) => safeRef(f, null, "CI workflow")),
          commitSha: currentCommit,
          measuredAt: now,
          recommendations: ["Automate dependency audit, unit tests, and build verification in CI."],
          verificationSteps: ["Review workflow logs on your CI platform."],
        }),
      );
    }
    pushChecks("test-coverage", list);
  }

  /* ---- Assemble Categories & Totals ---- */
  const allChecks = [];
  const categories = CATEGORY_DEFINITIONS.map((def) => {
    const items = checksByCategory.get(def.id) || [];
    if(def.id==="test-coverage"&&importedTests.length>testReports.length)items.push(makeCheck({id:"outdated-tests",category:def.id,status:"STALE",title:"Tests from another revision",evidenceType:"test-report",evidence:["Excluded from current results. Import tests for this commit."]}));
    for(const item of items){
      if(!item.isTest||item.evidenceType!=="test-report")continue;
      const category={"authentication":"authentication","authorization":"authorization","input-validation":"validation"}[def.id];
      const reports=def.id==="dependencies"?[auditReport].filter(Boolean):testReports.filter(r=>!category||r.suites?.some(s=>s.category===category));
      if(category&&reports.length)item.measuredAt=Math.max(...reports.map(r=>r.importedAt));
      if(reports.some(r=>revisionState(r.commitSha,currentCommit)==="Revision unlinked")){
        item.verifiedAt=null;
        item.evidence.unshift("Imported report · revision unlinked");
        if(item.status==="PASSED")item.status="UNVERIFIED";
      }
      if(item.status==="PASSED"&&category&&reports.some(r=>r.suites.some(s=>s.category===category&&s.skipped))){item.status="WARNING";item.evidence.push("Some tests were skipped.");item.verifiedAt=null;}
    }
    allChecks.push(...items);
    const metrics = computeSecurityMetrics(items);
    const status = summarizeCategoryStatus(items);
    const latestTs = items.reduce((mx, it) => Math.max(mx, it.measuredAt || 0, it.verifiedAt || 0), 0) || null;
    const refs = items.flatMap((it) => it.sourceReferences || []).slice(0, 6);
    const recs = [...new Set(items.flatMap((it) => it.recommendations || []))].slice(0, 6);
    const verify = [...new Set(items.flatMap((it) => it.verificationSteps || []))].slice(0, 4);
    return {
      ...def,
      status,
      statusMeta: STATUS_META[status] || STATUS_META.UNVERIFIED,
      checks: items,
      metrics,
      latestAt: latestTs,
      sourceReferences: refs,
      recommendations: recs,
      verificationSteps: verify,
      documentation: getDocsForCategory(def.id, 4),
      whatReviewed: items.map((i) => i.title),
    };
  });

  const summary = computeSecurityMetrics(allChecks);
  const apiInventory = checksByCategory.get("api-endpoint-rows") || [];
  const pkgItems = repo.packages.slice(0, 60).map((p) => ({
    name: redactText(p.name, 80),
    version: redactText(p.version || "", 32),
    file: redactText(p.file || "package.json", 120),
    dev: Boolean(p.dev),
    imported: repo.importedPkgs.has(String(p.name || "").toLowerCase()),
  }));
  const dependencyBreakdown = {
    total: repo.packages.length,
    runtime: repo.packages.filter((p) => !p.dev).length,
    dev: repo.packages.filter((p) => p.dev).length,
    imported: repo.packages.filter((p) => repo.importedPkgs.has(String(p.name || "").toLowerCase())).length,
    lockfiles: repo.manifests.filter((m) => !m.endsWith("package.json")),
    items: pkgItems,
  };

  // Code structure grouping from real repository paths (no invented folders/files)
  const structureMap = {
    "API & Server": [],
    "Pages & Components": [],
    "Config & Manifests": [],
    "Tests & Workflows": [],
    "Other Modules": [],
  };
  for (const p of repo.paths.slice(0, 220)) {
    if (/(?:^|\/)(?:api|server|backend|routes?|controllers?|middleware)\/|route\.[cm]?[jt]sx?$/i.test(p)) {
      structureMap["API & Server"].push(p);
    } else if (/(?:^|\/)(?:pages|app|components|features)\//i.test(p)) {
      structureMap["Pages & Components"].push(p);
    } else if (/(?:package\.json|next\.config|tsconfig|Dockerfile|\.gitignore|eslint|vercel\.json|render\.yaml)/i.test(p)) {
      structureMap["Config & Manifests"].push(p);
    } else if (/(?:^|\/)(?:tests?|__tests__|\.github\/workflows)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(p)) {
      structureMap["Tests & Workflows"].push(p);
    } else {
      structureMap["Other Modules"].push(p);
    }
  }
  const codeStructure = Object.entries(structureMap)
    .filter(([, files]) => files.length > 0)
    .map(([group, files]) => ({ group, count: files.length, files: files.slice(0, 12) }));

  // Real chronological timeline of measured events + what needs attention next
  const timeline = [];
  if (repo.loaded) {
    timeline.push({
      id: "tl-repo",
      step: "Source indexed",
      detail: `${repo.filesRead} file(s) scanned · ${repo.routes.length} routes · ${repo.packages.length} packages${repo.commitSha ? ` (${repo.commitSha.slice(0, 7)})` : ""}`,
      status: repo.notes.length ? "WARNING" : "PASSED",
      at: now,
    });
  }
  if (pageAt) {
    const hdrPass = headerChecks.filter((h) => h.pass).length;
    timeline.push({
      id: "tl-http",
      step: "HTTP & Headers checked",
      detail: `HTTP ${page?.status || "—"} · ${hdrPass}/${headerChecks.length} response header checks passed`,
      status: hdrPass === headerChecks.length && headerChecks.length ? "PASSED" : "WARNING",
      at: pageAt,
    });
  }
  if (sslInfo) {
    timeline.push({
      id: "tl-tls",
      step: "TLS certificate probed",
      detail: sslInfo.applicable === false ? "HTTP target (no TLS)" : sslInfo.valid ? `${sslInfo.protocol || "TLS"} valid · ${sslInfo.daysRemaining ?? "?"}d left` : sslInfo.error || "Invalid certificate",
      status: sslInfo.applicable === false ? "NOT_APPLICABLE" : sslInfo.valid ? "PASSED" : sslInfo.error ? "ERROR" : "FAILED",
      at: pageAt || now,
    });
  }
  for (const rep of importedReports.slice(0, 3)) {
    timeline.push({
      id: `tl-imp-${rep.kind}-${rep.importedAt}`,
      step: `Imported ${rep.label}`,
      detail: rep.kind === "npm-audit" ? `${rep.vulnerabilities?.total ?? 0} CVE advisory item(s)` : `${rep.passed ?? 0} passed · ${rep.failed ?? 0} failed`,
      status: revisionState(rep.commitSha,currentCommit)==="Different revision"?"STALE":"INFORMATIONAL",
      at: rep.importedAt,
    });
  }
  const openActions = allChecks.filter((c) => ["FAILED", "WARNING", "STALE", "ERROR"].includes(c.status));
  timeline.push({
    id: "tl-next",
    step: openActions.length ? "Action needed next" : "No immediate gaps",
    detail: openActions.length
      ? `${openActions.length} item(s) to fix: ${openActions.slice(0, 2).map((c) => c.title).join(", ")}`
      : "Import test / audit reports to raise overall evidence coverage.",
    status: openActions.some((c) => c.status === "FAILED") ? "FAILED" : openActions.length ? "WARNING" : "INFORMATIONAL",
    at: now,
  });

  // Compact per-category highlight metric (strictly real measured data)
  const highlights = {
    "code-review": repo.loaded ? `${repo.filesRead} files · ${repo.routes.length} routes` : "No repo loaded",
    dependencies: repo.packages.length ? `${repo.packages.length} pkgs · ${dependencyBreakdown.imported} imported` : "No manifest",
    credentials: repo.sensitivePathCount > 0 ? `${repo.sensitivePathCount} flagged path` : page?.security?.poweredBy ? "Header leak" : "Header hidden",
    authentication: `${repo.authRoutes.length} auth route(s)`,
    authorization: `${repo.adminRoutes.length} restricted route(s)`,
    "input-validation": repo.hasPkg(["zod", "joi", "yup", "ajv", "express-validator", "valibot"]).join(", ") || "Unverified",
    "api-security": `${apiInventory.length} API route(s)`,
    database: repo.hasPkg(["mongodb", "mongoose", "pg", "mysql", "mysql2", "redis", "ioredis", "prisma", "@prisma/client"]).join(", ") || "No DB client",
    encryption: sslInfo?.valid ? `${sslInfo.protocol || "TLS"} · ${sslInfo.daysRemaining ?? "?"}d` : sslInfo?.applicable === false ? "HTTP" : "Unverified",
    configuration: repo.loaded ? `${repo.configFiles.length} config file(s)` : "Unverified",
    monitoring: `${monitors?.length || 0} monitor(s)`,
    "test-coverage": testReports.length ? `${testReports.reduce((a, r) => a + r.passed, 0)} passed` : `${repo.testFiles.length} test file(s)`,
  };
  for (const cat of categories) {
    cat.highlight = highlights[cat.id] || cat.statusMeta.label;
  }

  return enrichSecurityReport({
    version: 1,
    projectId: project?.id || null,
    projectName: project?.name || "Project",
    repo: repo.repo,
    commitSha: currentCommit,
    sourceMode,
    sourceCoverage: repo.loaded
      ? {
          filesRead: repo.filesRead,
          filesEligible: repo.filesEligible,
          skipped: repo.skipped,
          truncated: repo.truncated,
          framework: repo.framework,
        }
      : null,
    codeStructure,
    timeline,
    stale: isSourceStale,
    analyzedAt: now,
    summary,
    categories,
    checks: allChecks,
    apiInventory,
    dependencyBreakdown,
    importedReports: importedReports.map((r) => ({
      kind: r.kind,
      label: r.label,
      importedAt: r.importedAt,
      commitSha: r.commitSha || null,
    })),
    limitations: [
      !repo.loaded ? "Repository source metadata is not loaded." : repo.truncated ? "Repository scan is partial; unindexed files were not analyzed." : null,
      !page?.security ? "Live HTTP response headers have not been measured." : null,
      !sslInfo ? "TLS certificate has not been probed." : null,
      !importedReports.length ? "No dependency audit or security test report has been imported." : null,
      "WingOS performs defensive evidence review only — never penetration testing or full security certification.",
    ].filter(Boolean),
  }, { page, sslInfo, repo, deep, headerChecks, importedReports, serverLibraries });
}

/* ------------------ Normalized 4-Dimension Classification & Analytics ------------------ */

export function classifyFindingDimensions(check) {
  const id = String(check?.id || "");
  const st = check?.status || "UNVERIFIED";
  const isHeaderCheck = id.startsWith("api-hdr-") || id === "enc-hsts" || id === "cred-header-leak";
  const isTestCheck = Boolean(check?.isTest);

  // 1. Finding type (never call missing headers a confirmed vulnerability)
  let findingType = "Informational observation";
  if (st === "FAILED" && isTestCheck) findingType = "Confirmed vulnerability";
  else if (st === "FAILED" && id === "enc-tls") findingType = "Security misconfiguration";
  else if (isHeaderCheck && st === "WARNING") findingType = "Missing defense or hardening control";
  else if (id === "code-error-handling" && st === "WARNING") findingType = "Code quality concern";
  else if (st === "WARNING") findingType = "Potential security risk";
  else if (st === "ERROR") findingType = "Informational observation";
  else if (st === "UNVERIFIED" || st === "NOT_TESTED") findingType = "Informational observation";

  // 2. Verification status
  let verificationStatus = "Not verified";
  if (st === "PASSED" || (st === "FAILED" && isTestCheck)) verificationStatus = "Confirmed";
  else if (st === "WARNING" && (isHeaderCheck || check?.evidenceType === "runtime")) verificationStatus = "Observed";
  else if (st === "WARNING" || st === "STALE") verificationStatus = "Suspected";
  else if (st === "INFORMATIONAL" || st === "UNVERIFIED") verificationStatus = "Requires manual verification";

  // 3. Measurement status
  let measurementStatus = "Not measured";
  if (st === "PASSED" || st === "FAILED" || (isHeaderCheck && st === "WARNING")) measurementStatus = "Measured";
  else if (st === "NOT_APPLICABLE") measurementStatus = "Not applicable";
  else if (st === "ERROR") measurementStatus = "Analysis failed";
  else if (st === "WARNING" || st === "INFORMATIONAL" || st === "STALE") measurementStatus = "Partially measured";
  else if (st === "NOT_TESTED") measurementStatus = "Not measured";

  // 4. Normalized severity (missing CSP/HSTS/headers are capped at Medium/Low)
  const rawSev = String(check?.severity || "").toLowerCase();
  let severityLabel = "Unassigned";
  if (st === "PASSED" || st === "NOT_APPLICABLE") severityLabel = "Informational";
  else if (isHeaderCheck && st === "WARNING") severityLabel = id === "api-hdr-csp" || id === "enc-hsts" ? "Medium" : "Low";
  else if (rawSev === "critical") severityLabel = "Critical";
  else if (rawSev === "high") severityLabel = "High";
  else if (rawSev === "medium") severityLabel = "Medium";
  else if (rawSev === "low") severityLabel = "Low";
  else if (st === "INFORMATIONAL") severityLabel = "Informational";

  // Source libraries attribution (strictly factual)
  const sourceLibraries = [];
  if (id.startsWith("api-hdr-") || id === "enc-hsts" || id === "cred-header-leak") sourceLibraries.push("http-probe");
  else if (id === "enc-tls") sourceLibraries.push("node:tls");
  else if (id === "deps-sca-audit") sourceLibraries.push("npm-audit");
  else if (id === "mon-runtime-errors") sourceLibraries.push("playwright");
  else if (id.startsWith("code-") || id.startsWith("api-endpoint") || id.startsWith("auth-") || id.startsWith("authz-")) sourceLibraries.push("@lezer/javascript");
  else if (check?.evidenceType === "test-report") sourceLibraries.push("imported-report");
  else sourceLibraries.push("wingos-rules");

  return {
    findingType,
    verificationStatus,
    measurementStatus,
    severityLabel,
    sourceLibraries,
  };
}

function enrichSecurityReport(report, { page, sslInfo, repo, deep, headerChecks = [], importedReports = [], serverLibraries = [] } = {}) {
  const severityDistribution = { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0, Unassigned: 0 };
  const measurementDistribution = { Measured: 0, "Partially measured": 0, "Not measured": 0, Unavailable: 0, "Analysis failed": 0, "Not applicable": 0 };
  let verifiedControls = 0;
  let missingControls = 0;
  let unverifiedControls = 0;

  const plainSourceLabel = (evidenceType, id) => {
    if (id === "enc-tls" || id === "enc-tls-expiry") return "TLS check";
    if (id.startsWith("api-hdr-") || id === "enc-hsts" || id === "cred-header-leak" || id === "api-external-scripts") return "Live HTTP check";
    if (id === "mon-runtime-errors" || id === "mon-a11y-runtime") return "Browser check";
    if (evidenceType === "test-report") return "Imported report";
    if (evidenceType === "static-analysis" || evidenceType === "repository") return "Source scan";
    if (evidenceType === "manifest") return "Package manifest";
    if (evidenceType === "runtime") return "Live check";
    return "Config review";
  };

  for (const chk of report.checks) {
    const dim = classifyFindingDimensions(chk);
    Object.assign(chk, dim);
    chk.evidenceLabel = plainSourceLabel(chk.evidenceType, chk.id);
    chk.whatDetected = chk.evidence[0] || chk.recorded || "Nothing recorded yet.";
    chk.whyItMatters = dim.findingType === "Missing defense or hardening control"
      ? "These browser headers act as an extra safety shield. Missing one doesn't mean you are hacked, but adding it makes your site safer."
      : dim.findingType === "Confirmed vulnerability"
        ? "Confirmed by an imported security or audit report. Fix this first and re-run your report to verify."
        : dim.findingType === "Code quality concern"
          ? "Risky code patterns or silent errors can cause bugs or open security holes if untrusted user data reaches them."
          : "Check this against how your app handles real user data and requests.";
    chk.whereDetected = chk.sourceReferences[0]
      ? `${chk.sourceReferences[0].file}${chk.sourceReferences[0].line ? `:${chk.sourceReferences[0].line}` : ""}`
      : (chk.evidenceType === "runtime" ? (page?.url || report.projectName) : chk.category);
    chk.potentialImpact = chk.status === "PASSED" || chk.status === "NOT_APPLICABLE"
      ? "Looks good — no issue found here."
      : dim.severityLabel === "Critical" || dim.severityLabel === "High"
        ? "Higher impact if exposed online — review and fix soon."
        : "Low to medium extra-protection impact depending on the page.";
    chk.analysisLimitations = dim.measurementStatus === "Measured"
      ? "Snapshot from the latest check — run Refresh after making changes."
      : "Full runtime behavior could not be confirmed yet.";

    severityDistribution[dim.severityLabel] = (severityDistribution[dim.severityLabel] || 0) + 1;
    measurementDistribution[dim.measurementStatus] = (measurementDistribution[dim.measurementStatus] || 0) + 1;
    if (chk.status === "PASSED") verifiedControls++;
    else if (chk.status === "FAILED" || (chk.status === "WARNING" && dim.findingType === "Missing defense or hardening control")) missingControls++;
    else if (["UNVERIFIED", "NOT_TESTED"].includes(chk.status)) unverifiedControls++;
  }

  const defenseCoverage = {
    verifiedControls,
    missingControls,
    unverifiedControls,
    totalControls: verifiedControls + missingControls + unverifiedControls,
  };

  // Dedicated chart data: HTTP Header Checks
  const shortHeaderName = {
    csp: "CSP",
    hsts: "HSTS",
    xfo: "X-Frame",
    xcto: "NoSniff",
    ref: "Referrer",
    perm: "Permissions",
    powered: "No Leak",
    transport: "HTTPS",
    cors: "CORS",
  };
  const headerChecksChart = headerChecks.map((h) => ({
    id: h.id,
    label: h.label,
    shortLabel: shortHeaderName[h.id] || h.id.toUpperCase(),
    pass: Boolean(h.pass),
    status: h.pass ? "Passed" : "Missing",
    detail: h.detail || (h.pass ? "Present" : "Missing"),
    severity: h.severity || "medium",
  }));

  // Dedicated chart data: TLS Certificate Health
  const tlsSummary = {
    measured: Boolean(sslInfo),
    applicable: sslInfo ? sslInfo.applicable !== false : null,
    valid: Boolean(sslInfo?.valid),
    protocol: sslInfo?.protocol || null,
    issuer: sslInfo?.issuer || null,
    daysRemaining: sslInfo?.daysRemaining ?? null,
    error: sslInfo?.error || null,
    https: page?.url ? String(page.url).startsWith("https://") : null,
    hsts: page?.security ? Boolean(page.security.strictTransportSecurity) : null,
  };

  // Dedicated chart data: Source Indexing Overview
  const sourceIndexChart = {
    loaded: Boolean(repo?.loaded),
    filesRead: repo?.filesRead || 0,
    filesEligible: repo?.filesEligible ?? repo?.filesRead ?? 0,
    skipped: repo?.skipped || 0,
    truncated: Boolean(repo?.truncated),
    routes: repo?.routes?.length || 0,
    middleware: repo?.middleware?.length || 0,
    packages: repo?.packages?.length || 0,
    securitySignals: repo?.securitySignals?.length || 0,
    framework: repo?.framework || null,
  };

  // Single-source-of-truth Radar across all 12 domains (0-100 measured ratio)
  const radarShort = {
    "code-review": "Code",
    dependencies: "Packages",
    credentials: "Secrets",
    authentication: "Login",
    authorization: "Access",
    "input-validation": "Inputs",
    "api-security": "APIs",
    database: "Database",
    encryption: "HTTPS/TLS",
    configuration: "Config",
    monitoring: "Logs",
    "test-coverage": "Tests",
  };
  const categoryRadar = report.categories.map((c) => ({
    id: c.id,
    subject: radarShort[c.id] || c.title.split(" ")[0],
    fullTitle: c.title,
    coverage: c.metrics.evidenceCoverage ?? 0,
    passRate: c.metrics.verifiedPassRate ?? null,
    measured: c.metrics.verifiedApplicable,
    total: c.metrics.applicable,
    hasMeasurement: c.metrics.verifiedApplicable > 0,
    status: c.statusMeta?.label || c.status,
    tone: c.statusMeta?.tone || "grey",
  }));

  // 8-step Plain-English Request Protection Flow (kept at 8 stages)
  const hasHdrs = Boolean(page?.security);
  const hdrPassCount = headerChecks.filter((h) => h.pass).length;
  const hdrMissCount = headerChecks.length - hdrPassCount;
  const hasGuards = (repo?.guards || []).length > 0;
  const anyAuthGuard = (repo?.guards || []).some((g) => g.auth);
  const anyValGuard = (repo?.guards || []).some((g) => g.validation);
  const anyErrGuard = (repo?.guards || []).some((g) => g.errorHandling);
  const isHttps = page?.url ? String(page.url).startsWith("https://") : false;
  const requestFlowPipeline = [
    {
      stage: "Visitor arrives",
      scope: "Live site",
      status: page?.status ? "Verified" : "Unavailable",
      detail: page?.status ? `Site replied with HTTP ${page.status}.` : "Run Refresh to check if the site responds.",
    },
    {
      stage: "HTTPS & headers",
      scope: hasHdrs ? "Live headers" : "Not checked",
      status: hasHdrs ? (hdrMissCount > 0 || !isHttps ? "Incomplete" : "Verified") : "Unavailable",
      detail: hasHdrs
        ? (hdrMissCount ? `${hdrPassCount}/${headerChecks.length} safety headers on (${hdrMissCount} missing).` : `All ${headerChecks.length} checked headers are enabled.`)
        : "Headers not scanned yet.",
    },
    {
      stage: "Input checks",
      scope: "Your code",
      status: anyValGuard ? "Verified" : hasGuards ? "Incomplete" : "Unavailable",
      detail: anyValGuard ? "Validation rules detected in route files." : repo?.loaded ? "No validation helper seen in scanned files." : "Load code to inspect input checks.",
    },
    {
      stage: "Login check",
      scope: "Your code",
      status: anyAuthGuard ? "Verified" : repo?.loaded ? "Incomplete" : "Unavailable",
      detail: anyAuthGuard ? "Auth/session guard found in route files." : repo?.loaded ? "Confirm login protection on private routes." : "Load code to inspect login guards.",
    },
    {
      stage: "Access rights",
      scope: "Test proof",
      status: report.checks.some((c) => c.id === "authz-tests" && c.status === "PASSED") ? "Verified" : "Unavailable",
      detail: "Needs tests proving users only see their own data.",
    },
    {
      stage: "Route handler",
      scope: "Your code",
      status: (repo?.routes || []).length > 0 ? "Verified" : "Unavailable",
      detail: (repo?.routes || []).length ? `${repo.routes.length} API/page routes found in your code.` : "No routes indexed yet.",
    },
    {
      stage: "Error safety",
      scope: "Your code",
      status: (repo?.notes || []).length > 0 ? "Incomplete" : anyErrGuard ? "Verified" : "Unavailable",
      detail: (repo?.notes || []).length ? `${repo.notes.length} empty catch block(s) could hide errors.` : anyErrGuard ? "try/catch error blocks found." : "Run source scan to check error handling.",
    },
    {
      stage: "Safe reply",
      scope: "Live site",
      status: page?.security ? (page.security.poweredBy ? "Incomplete" : "Verified") : "Unavailable",
      detail: page?.security ? (page.security.poweredBy ? "Server reveals its tech stack name." : "Tech stack signature is hidden.") : "Reply headers not checked yet.",
    },
  ];

  // Encryption breakdown separating Transport vs Application-level encryption
  const encryptionBreakdown = {
    transport: [
      { label: "HTTPS availability", status: String(page?.url || "").startsWith("https://") ? "Verified" : page?.url ? "Missing" : "Not measured", detail: page?.url ? (String(page.url).startsWith("https://") ? "HTTPS origin" : "Plain HTTP") : "No URL probed" },
      { label: "TLS certificate", status: sslInfo?.applicable === false ? "Not applicable" : sslInfo?.valid ? "Verified" : sslInfo?.error ? "Unavailable" : sslInfo ? "Failed" : "Not measured", detail: sslInfo?.issuer || sslInfo?.error || "Awaiting TLS probe" },
      { label: "TLS protocol", status: sslInfo?.protocol ? "Verified" : "Not measured", detail: sslInfo?.protocol || "Not measured" },
      { label: "Certificate expiry", status: sslInfo?.daysRemaining != null ? (sslInfo.daysRemaining < 14 ? "Review" : "Verified") : "Not measured", detail: sslInfo?.daysRemaining != null ? `${sslInfo.daysRemaining} day(s) remaining` : "Unknown" },
      { label: "HSTS header", status: page?.security?.strictTransportSecurity ? "Verified" : page?.security ? "Missing" : "Not measured", detail: page?.security?.hstsHeader || (page?.security ? "Header absent" : "Not measured") },
    ],
    application: [
      { label: "Password hashing", status: repo?.hasPkg?.(["bcrypt", "bcryptjs", "argon2"])?.length ? "Declared only" : "Unknown", detail: "Runtime cost & salt config require source/test evidence" },
      { label: "Database encryption", status: "Unknown", detail: "Infrastructure setting not observable via HTTP or manifests" },
      { label: "Token storage", status: "Unknown", detail: "Requires cookie/session runtime inspection" },
    ],
  };

  // Improvement Roadmap (strictly derived from real checks)
  const roadmap = { immediate: [], important: [], hardening: [], verification: [], optional: [] };
  for (const chk of report.checks) {
    if (chk.status === "PASSED" || chk.status === "NOT_APPLICABLE") continue;
    const item = { id: chk.id, category: chk.category, title: chk.title, severity: chk.severityLabel, type: chk.findingType, recommendation: chk.recommendations[0] || "Review evidence and verify control behavior." };
    if (chk.status === "FAILED" && ["Critical", "High"].includes(chk.severityLabel)) roadmap.immediate.push(item);
    else if (chk.status === "FAILED" || (chk.status === "WARNING" && chk.severityLabel === "High")) roadmap.important.push(item);
    else if (chk.findingType === "Missing defense or hardening control" || chk.status === "WARNING") roadmap.hardening.push(item);
    else if (["UNVERIFIED", "NOT_TESTED", "STALE", "ERROR"].includes(chk.status)) roadmap.verification.push(item);
    else roadmap.optional.push(item);
  }

  // Real WingOS Library Intelligence (never fabricates execution or fictional versions)
  const libList = Array.isArray(serverLibraries) && serverLibraries.length ? serverLibraries : [
    { name: "node:tls", version: "built-in", category: "Transport Security", purpose: "TLS handshake & certificate expiry probe.", installed: true },
    { name: "cheerio", version: "server", category: "HTML & SEO Parsing", purpose: "Parses public HTML documents & meta tags.", installed: true },
    { name: "@lezer/javascript", version: "server/client", category: "Source Code AST", purpose: "Static route & handler parsing.", installed: true },
    { name: "lighthouse", version: "server", category: "Lab Audits", purpose: "Performance, accessibility, SEO & best practices.", installed: true },
    { name: "axe-core", version: "server", category: "Accessibility", purpose: "Automated WCAG checks in browser sessions.", installed: true },
    { name: "playwright", version: "optional", category: "Browser Inspection", purpose: "Chromium/CDP runtime capture.", installed: true },
  ];
  const executedMap = {
    "node:tls": Boolean(sslInfo),
    cheerio: Boolean(page?.html),
    "@lezer/javascript": Boolean(repo?.loaded),
    playwright: Boolean(deep),
    "axe-core": Boolean(deep?.accessibility?.available),
    lighthouse: false,
  };
  const libraryInventory = libList.map((lib) => {
    const executed = Boolean(executedMap[lib.name]);
    const relatedChecks = report.checks.filter((c) => (c.sourceLibraries || []).includes(lib.name));
    return {
      ...lib,
      executionStatus: executed ? "Executed" : "Installed (not executed)",
      checksPerformed: executed ? relatedChecks.length : 0,
      findingsCount: executed ? relatedChecks.filter((c) => ["FAILED", "WARNING"].includes(c.status)).length : 0,
      warningsCount: executed ? relatedChecks.filter((c) => c.status === "WARNING").length : 0,
      failedCount: executed ? relatedChecks.filter((c) => c.status === "FAILED").length : 0,
      lastRunAt: executed ? report.analyzedAt : null,
      limitation: lib.name === "node:tls"
        ? "Checks transport encryption only, not application logic."
        : lib.name === "@lezer/javascript"
          ? "Static syntax review only; cannot prove runtime enforcement."
          : lib.name === "cheerio"
            ? "Inspects initial HTML only, not JS-rendered DOM."
            : "Only executed when explicitly triggered by its module.",
    };
  });

  // Verified findings strictly separated from hardening gaps & unverified items
  const verifiedFindings = report.checks.filter((c) => c.findingType === "Confirmed vulnerability" || c.status === "FAILED");

  return {
    ...report,
    severityDistribution,
    measurementDistribution,
    defenseCoverage,
    headerChecksChart,
    tlsSummary,
    sourceIndexChart,
    categoryRadar,
    requestFlowPipeline,
    encryptionBreakdown,
    roadmap,
    libraryInventory,
    verifiedFindings,
  };
}

/* ------------------ Report Comparison (Phase 18) ------------------ */

export function compareSecurityReports(previous, current) {
  if (!previous?.checks || !current?.checks) return null;
  const prevMap = new Map(previous.checks.map((c) => [c.id, c]));
  const currMap = new Map(current.checks.map((c) => [c.id, c]));
  const newlyVerified = [];
  const resolved = [];
  const newFailures = [];
  const staleFindings = [];
  const unchanged = [];
  const missingNow = [];

  for (const [id, curr] of currMap) {
    const prev = prevMap.get(id);
    if (!prev) {
      if(curr.status==="FAILED")newFailures.push(curr);
      else if (STATUS_META[curr.status]?.verified) newlyVerified.push(curr);
      continue;
    }
    if (prev.status!=="FAILED" && curr.status==="FAILED") {newFailures.push(curr);
    } else if (!STATUS_META[prev.status]?.verified && STATUS_META[curr.status]?.verified) {
      newlyVerified.push(curr);
    } else if (prev.status === "FAILED" && curr.status === "PASSED") {
      resolved.push(curr);

    } else if (curr.status === "STALE") {
      staleFindings.push(curr);
    } else if (prev.status === curr.status) {
      unchanged.push(curr);
    }
  }

  for (const [id, prev] of prevMap) {
    // Never mark a historical finding resolved merely because the check disappeared.
    if (!currMap.has(id) && ["FAILED", "WARNING"].includes(prev.status)) {
      missingNow.push(prev);
    }
  }

  const prevCov = previous.summary?.evidenceCoverage ?? null;
  const currCov = current.summary?.evidenceCoverage ?? null;
  return {
    previousCommit: previous.commitSha || null,
    currentCommit: current.commitSha || null,
    previousAt: previous.analyzedAt || null,
    currentAt: current.analyzedAt || null,
    coverageDelta: prevCov != null && currCov != null ? currCov - prevCov : null,
    newlyVerifiedCount: newlyVerified.length,
    resolvedCount: resolved.length,
    newFailuresCount: newFailures.length,
    staleCount: staleFindings.length,
    unchangedCount: unchanged.length,
    missingFindingsCount: missingNow.length,
    resolved: resolved.slice(0, 6).map((c) => c.title),
    newFailures: newFailures.slice(0, 6).map((c) => c.title),
    missingFindings: missingNow.slice(0, 6).map((c) => c.title),
  };
}

/* ------------------ Wing AI Compact Security Context Builder (Phases 10, 14, 16) ------------------ */

export function buildSecurityAiContext(report, focusCategoryId = null) {
  if (!report?.summary) return null;
  const focus = focusCategoryId ? report.categories.find((c) => c.id === focusCategoryId) : null;
  const priorityChecks = (focus ? focus.checks : report.checks)
    .filter((c) => ["FAILED", "WARNING", "STALE", "ERROR"].includes(c.status))
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      group:groupFor(c), evidenceType:c.evidenceType,
      category: c.category,
      title: c.title,
      status: c.status,
      severity: c.severity,
      evidence: c.evidence[0] || "",
      source: c.sourceReferences[0] ? `${c.sourceReferences[0].file}${c.sourceReferences[0].line ? `:${c.sourceReferences[0].line}` : ""}` : null,
    }));
  return {
    commitSha: report.commitSha ? report.commitSha.slice(0, 12) : null,
    sourceMode: report.sourceMode,
    stale: Boolean(report.stale),
    analyzedAt: report.analyzedAt,
    verifiedPassRate: report.summary.verifiedPassRate,
    evidenceCoverage: report.summary.evidenceCoverage,
    testCoverage: report.summary.testCoverage,
    counts: report.summary.counts,
    severityDistribution: report.severityDistribution || null,
    defenseCoverage: report.defenseCoverage || null,
    verifiedFindingsCount: report.verifiedFindings?.length || 0,
    focusCategory: focus
      ? {
          id: focus.id,
          title: focus.title,
          status: focus.status,
          highlight: focus.highlight || "",
          evidenceCoverage: focus.metrics.evidenceCoverage,
          verifiedPassRate: focus.metrics.verifiedPassRate,
          checks: focus.checks.slice(0, 6).map((c) => ({
            title: c.title,
            status: c.status,
            recorded: c.recorded,
            evidence: c.evidence[0] || "",
            verificationSteps: c.verificationSteps || [],
          })),
          verificationSteps: focus.verificationSteps || [],
        }
      : null,
    priorityChecks,
    apiEndpoints: (report.apiInventory || []).slice(0, 14).map((e) => ({
      method: e.method,
      path: e.path,
      file: e.file ? `${e.file}${e.line ? `:${e.line}` : ""}` : null,
      posture: e.posture,
      why: redactText(e.why, 160),
      lastStatus: e.lastStatus,
    })),
    unverifiedCategories: report.categories
      .filter((c) => ["UNVERIFIED", "NOT_TESTED"].includes(c.status))
      .map((c) => c.id),
    docs: getCompactDocIndex(focusCategoryId ? [focusCategoryId] : ["code-review", "api-security", "dependencies"]),
    limitations: report.limitations.slice(0, 4),
  };
}
