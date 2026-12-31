import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORY_DEFINITIONS,
  analyzeSecurityPosture,
  parseImportedSecurityReport,
  computeSecurityMetrics,
  compareSecurityReports,
  buildSecurityAiContext,
  redactText,
} from "../../client/lib/security-analysis.mjs";
import { SECURITY_DOC_REGISTRY, getDocsForCategory } from "../../client/lib/security-docs.mjs";
import { buildProjectKnowledge } from "../../client/lib/project-knowledge.mjs";
import { boundedKnowledge } from "../ai-project-context.mjs";
import { runSecurityAnalysisForOwner } from "../security-analysis.mjs";
import { analyzeCode } from "../../client/lib/inspect.mjs";
import { buildSecurityDashboard, DASHBOARD_CATEGORIES, buildFindingAiPrompt } from "../../client/lib/security-dashboard.mjs";

test("empty project produces all 12 categories with zero fake pass rates", () => {
  const report = analyzeSecurityPosture({ project: { id: "p1", name: "Empty" } });
  assert.equal(report.categories.length, 12);
  assert.deepEqual(report.categories.map((c) => c.id), CATEGORY_DEFINITIONS.map((d) => d.id));
  assert.equal(report.summary.verifiedPassRate, null);
  assert.equal(report.summary.evidenceCoverage, 0);
  assert.equal(report.summary.testCoverage, null);
  const cred = report.categories.find((c) => c.id === "credentials");
  assert.match(cred.checks[0].evidence[0], /has not been verified/i);
  const tests = report.categories.find((c) => c.id === "test-coverage");
  assert.equal(tests.checks[0].status, "NOT_TESTED");
});

test("metrics formula never counts unverified or N/A checks as passed", () => {
  const m = computeSecurityMetrics([
    { status: "PASSED", isTest: false },
    { status: "FAILED", isTest: true },
    { status: "UNVERIFIED", isTest: false },
    { status: "NOT_APPLICABLE", isTest: false },
    { status: "NOT_TESTED", isTest: true },
    { status: "ERROR", isTest: false },
  ]);
  assert.equal(m.applicable, 5);
  assert.equal(m.verifiedApplicable, 2);
  assert.equal(m.verifiedPassRate, 50);
  assert.equal(m.evidenceCoverage, 40);
  assert.equal(m.testCoverage, 20);
  assert.equal(m.missingCount, 2);
});

test("redaction strips credentials, tokens, DB connection strings, and emails", () => {
  const input = "secret=superSecret123 mongodb+srv://user:pw@cluster.example/db api_key=XYZ999 dev@company.com";
  const out = redactText(input);
  assert.ok(!out.includes("superSecret123"));
  assert.ok(!out.includes("pw@cluster"));
  assert.ok(!out.includes("XYZ999"));
  assert.ok(!out.includes("dev@company.com"));
});

test("Next.js ecosystem guidance does not suggest Express middleware", () => {
  const report = analyzeSecurityPosture({
    project: { id: "p2", name: "NextApp", url: "https://example.org" },
    code: {
      files: 4,
      available: 4,
      commit: "a".repeat(40),
      packages: [{ name: "next", version: "16.0.0", file: "package.json", dev: false }],
      routes: [],
      middleware: [],
      imports: [{ from: "src/app/page.tsx", target: "next/image" }],
      notes: [],
    },
    treeFiles: [{ path: "package.json" }, { path: "package-lock.json" }, { path: ".gitignore" }, { path: "next.config.ts" }],
    securityHeaders: {
      score: 75,
      checks: [
        { id: "csp", label: "Content-Security-Policy", pass: false, detail: "Missing", severity: "high" },
        { id: "xcto", label: "X-Content-Type-Options", pass: true, detail: "nosniff", severity: "medium" },
      ],
    },
    sslInfo: { applicable: true, valid: true, protocol: "TLSv1.3", issuer: "Let's Encrypt", daysRemaining: 45 },
    sourceMode: "github",
  });
  const deps = report.categories.find((c) => c.id === "dependencies");
  assert.match(deps.recommendations.join(" "), /do not add Express middleware/i);
  const enc = report.categories.find((c) => c.id === "encryption");
  assert.equal(enc.status, "PASSED");
});

test("parseImportedSecurityReport handles npm audit, test summary, and rejects invalid input", () => {
  const npm = parseImportedSecurityReport({
    metadata: {
      vulnerabilities: { critical: 0, high: 1, moderate: 2, low: 0, info: 0, total: 3 },
      dependencies: { total: 42 },
    },
    commitSha: "abcdef1234567",
  });
  assert.equal(npm.kind, "npm-audit");
  assert.equal(npm.vulnerabilities.high, 1);

  const suite = parseImportedSecurityReport({
    label: "CI Security",
    suites: [{ name: "Auth checks", category: "authentication", passed: 5, failed: 1, skipped: 0 }],
  });
  assert.equal(suite.kind, "test-report");
  assert.equal(suite.passed, 5);
  assert.equal(suite.failed, 1);

  assert.throws(() => parseImportedSecurityReport("not json"));
  assert.throws(() => parseImportedSecurityReport([1, 2, 3]));
  assert.throws(() => parseImportedSecurityReport({ foo: "bar" }));

  const report = analyzeSecurityPosture({
    project: { id: "p3", name: "Audited" },
    importedReports: [npm, suite],
  });
  assert.equal(report.categories.find((c) => c.id === "dependencies").status, "FAILED");
  assert.equal(report.categories.find((c) => c.id === "authentication").status, "FAILED");
});

test("compareSecurityReports tracks fixes/regressions and never closes missing findings", () => {
  const prev = {
    commitSha: "1111111",
    analyzedAt: 1000,
    summary: { evidenceCoverage: 40 },
    checks: [
      { id: "c1", title: "Old failure fixed", status: "FAILED" },
      { id: "c2", title: "Missing check", status: "FAILED" },
      { id: "c3", title: "Was passing", status: "PASSED" },
    ],
  };
  const curr = {
    commitSha: "2222222",
    analyzedAt: 2000,
    summary: { evidenceCoverage: 55 },
    checks: [
      { id: "c1", title: "Old failure fixed", status: "PASSED" },
      { id: "c3", title: "Was passing", status: "FAILED" },
    ],
  };
  const diff = compareSecurityReports(prev, curr);
  assert.equal(diff.resolvedCount, 1);
  assert.equal(diff.newFailuresCount, 1);
  assert.equal(diff.missingFindingsCount, 1);
  assert.equal(diff.coverageDelta, 15);
});

test("security doc registry and Wing AI bounded context preserve references safely", () => {
  assert.ok(SECURITY_DOC_REGISTRY.length >= 16);
  assert.ok(getDocsForCategory("authentication").length > 0);
  const report = analyzeSecurityPosture({
    project: { id: "p4", name: "AI Test" },
    page: { url: "https://example.org", status: 200, observedAt: Date.now(), security: { poweredBy: "Express" } },
    securityHeaders: { score: 50, checks: [{ id: "csp", label: "CSP", pass: false, detail: "Missing", severity: "high" }] },
  });
  const secCtx = buildSecurityAiContext(report, "api-security");
  assert.equal(secCtx.focusCategory.id, "api-security");
  const k = buildProjectKnowledge({ project: { name: "AI Test", url: "https://example.org" }, security: secCtx });
  const bounded = boundedKnowledge(k);
  assert.ok(bounded.security);
  assert.equal(bounded.security.focusCategory.id, "api-security");
});

test("backend runSecurityAnalysisForOwner isolates cache per owner and validates input", () => {
  const input = {
    project: { name: "Tenant A", url: "https://example.org" },
    code: { files: 1, commit: "b".repeat(40), packages: [{ name: "express", version: "5.0.0" }] },
    sourceMode: "github",
  };
  const first = runSecurityAnalysisForOwner("owner-1", input);
  const second = runSecurityAnalysisForOwner("owner-1", input);
  const otherOwner = runSecurityAnalysisForOwner("owner-2", input);
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(otherOwner.cached, false);
  assert.throws(() => runSecurityAnalysisForOwner("owner-1", { sourceMode: "invalid-mode" }));
});

test("apiInventory maps real discovered routes, handler static guards, and honest explanations", () => {
  const src = "import { z } from 'zod';\napp.post('/api/orders', requireAuth, (req, res) => { try { z.object({}).safeParse(req.body); } catch (e) {} });\n";
  const parsed = analyzeCode("server/orders.js", src);
  assert.equal(parsed.routes.length, 1);
  assert.equal(parsed.guards.auth, true);
  assert.equal(parsed.guards.validation, true);

  const report = analyzeSecurityPosture({
    project: { id: "p5", name: "API Test", url: "https://example.org" },
    code: {
      files: 1,
      available: 1,
      commit: "c".repeat(40),
      routes: parsed.routes,
      guards: [parsed.guards],
      packages: [{ name: "zod", version: "3.24.0", dev: false }],
      imports: [{ from: "server/orders.js", target: "zod" }],
      middleware: [],
      notes: [],
    },
    securityHeaders: {
      score: 100,
      checks: [{ id: "csp", label: "Content-Security-Policy", pass: true, detail: "default-src 'self'", severity: "high" }],
    },
    sourceMode: "github",
  });

  assert.equal(report.apiInventory.length, 1);
  assert.equal(report.apiInventory[0].posture, "Guarded (static)");
  assert.match(report.apiInventory[0].why, /auth\/session guard/i);
  assert.match(report.apiInventory[0].why, /Runtime auth\/pentest not executed/i);
  assert.equal(report.dependencyBreakdown.imported, 1);
});

test("4-dimension classification never marks missing headers as confirmed critical vulnerabilities", () => {
  const report = analyzeSecurityPosture({
    project: { id: "p6", name: "Headers Test", url: "https://example.org" },
    page: { url: "https://example.org", status: 200, observedAt: Date.now(), security: { poweredBy: null } },
    securityHeaders: {
      score: 40,
      checks: [
        { id: "csp", label: "Content-Security-Policy", pass: false, detail: "Missing", severity: "high" },
        { id: "hsts", label: "Strict-Transport-Security", pass: false, detail: "Missing", severity: "medium" },
      ],
    },
    sslInfo: { applicable: true, valid: true, protocol: "TLSv1.3", issuer: "Let's Encrypt", daysRemaining: 50 },
  });
  const csp = report.checks.find((c) => c.id === "api-hdr-csp");
  assert.equal(csp.findingType, "Missing defense or hardening control");
  assert.equal(csp.severityLabel, "Medium");
  assert.equal(report.verifiedFindings.length, 0);
  assert.equal(report.requestFlowPipeline.length, 8);
  assert.equal(report.encryptionBreakdown.application[0].status, "Unknown");
  assert.ok(report.libraryInventory.length >= 6);
  assert.ok(report.categoryRadar.length === 12);
});

test("static securitySignals emit real code, cookie, CORS, header, TLS, and source index checks", () => {
  const sample = [
    "const html = '<p>hi</p>';",
    "el.innerHTML = html;",
    "res.cookie('sid', id);",
    "app.use(cors({ origin: '*' }));",
  ].join("\n");
  const parsed = analyzeCode("server/app.js", sample);
  assert.ok(parsed.securitySignals.some((s) => s.id === "dom-xss"));
  assert.ok(parsed.securitySignals.some((s) => s.id === "cookie-no-flags"));
  assert.ok(parsed.securitySignals.some((s) => s.id === "wildcard-cors"));

  const report = analyzeSecurityPosture({
    project: { id: "p7", name: "Signals Test", url: "https://example.org" },
    code: {
      files: 3,
      available: 5,
      commit: "d".repeat(40),
      securitySignals: parsed.securitySignals,
      routes: [],
      middleware: [],
      packages: [],
      notes: [],
    },
    page: {
      url: "https://example.org",
      status: 200,
      observedAt: Date.now(),
      html: { externalScripts: [{ src: "http://cdn.example.org/a.js" }] },
      security: { poweredBy: null },
    },
    securityHeaders: {
      score: 50,
      checks: [
        { id: "csp", label: "Content-Security-Policy", pass: false, detail: "Missing", severity: "high" },
        { id: "xcto", label: "X-Content-Type-Options", pass: true, detail: "nosniff", severity: "medium" },
      ],
    },
    sslInfo: { applicable: true, valid: true, protocol: "TLSv1.3", issuer: "Let's Encrypt", daysRemaining: 42 },
  });

  assert.equal(report.checks.find((c) => c.id === "code-sec-patterns")?.status, "WARNING");
  assert.equal(report.checks.find((c) => c.id === "cred-cookie-flags")?.status, "WARNING");
  assert.equal(report.checks.find((c) => c.id === "api-cors-code")?.status, "WARNING");
  assert.equal(report.checks.find((c) => c.id === "api-external-scripts")?.status, "WARNING");
  assert.equal(report.checks.find((c) => c.id === "enc-tls-expiry")?.status, "PASSED");
  assert.equal(report.headerChecksChart.length, 2);
  assert.equal(report.tlsSummary.daysRemaining, 42);
  assert.equal(report.sourceIndexChart.filesRead, 3);
  assert.equal(report.checks.find((c) => c.id === "enc-tls")?.evidenceLabel, "TLS check");
});

test("buildSecurityDashboard exposes 8 deduplicated categories, hides internal tool names, and separates confidence from severity", () => {
  const raw = analyzeSecurityPosture({
    project: { id: "p8", name: "Dash Test", url: "https://example.org" },
    page: {
      url: "https://example.org",
      status: 200,
      observedAt: Date.now(),
      security: { poweredBy: "Express" },
      html: { externalScripts: [{ src: "http://cdn.example.org/app.js" }] },
    },
    securityHeaders: {
      score: 60,
      checks: [
        { id: "csp", label: "Content-Security-Policy", pass: false, detail: "Missing", severity: "high" },
        { id: "xcto", label: "X-Content-Type-Options", pass: true, detail: "nosniff", severity: "medium" },
      ],
    },
    sslInfo: { applicable: true, valid: true, protocol: "TLSv1.3", issuer: "Let's Encrypt", daysRemaining: 60 },
  });

  const dash = buildSecurityDashboard(raw);
  assert.equal(dash.categories.length, DASHBOARD_CATEGORIES.length);
  assert.equal(dash.categories.length, 8);

  // Zero duplicate finding IDs
  const ids = dash.findings.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);

  // Missing CSP is Needs Improvement, never Confirmed Vulnerability
  const csp = dash.findings.find((f) => f.id === "api-hdr-csp");
  assert.equal(csp.status, "Needs Improvement");
  assert.equal(csp.severity, "Medium");
  assert.equal(csp.confidence, "High");

  // No internal WingOS engine names leaked into visible finding text or AI prompts
  const serialized = JSON.stringify(dash.findings) + buildFindingAiPrompt(csp, "Dash Test", "abc1234");
  assert.doesNotMatch(serialized, /\b(cheerio|parse5|@lezer\/javascript|wingos-rules|http-probe|node:tls|lighthouse|axe-core|playwright)\b/i);

  // Public server API strips sourceLibraries and libraryInventory
  const apiRes = runSecurityAnalysisForOwner("owner-sanitized", {
    project: { name: "Sanitized", url: "https://example.org" },
    code: { files: 1, commit: "e".repeat(40), packages: [{ name: "next", version: "16.0.0" }] },
    sourceMode: "github",
  });
  assert.equal(apiRes.report.libraryInventory, undefined);
  assert.ok(apiRes.report.checks.every((c) => c.sourceLibraries === undefined));
});

test("buildSecurityDashboard reports insufficient data on empty project without fabricating scores", () => {
  const empty = analyzeSecurityPosture({ project: { id: "empty", name: "Empty" } });
  const dash = buildSecurityDashboard(empty);
  assert.equal(dash.hasEnoughData, false);
  assert.equal(dash.overallScore, null);
  assert.equal(dash.counts.passed, 0);
  assert.equal(dash.counts.confirmed, 0);
});
