import test from "node:test";
import assert from "node:assert/strict";
import { buildTrafficReport, trafficReportToCsv } from "../modules/traffic-testing/reports/traffic-report.mjs";

const config = {
  id: "test-id", projectId: "project-id", name: "Measured baseline",
  targetUrl: "https://example.com", mode: "light",
  config: { plannedSessions: 3, deviceProfile: "mobile", thresholds: { maxErrorRatePct: 20, maxAvgLoadMs: 500, maxP95Ms: 700 } },
};
const report = (sessions, extra = {}) => buildTrafficReport({
  test: config, sessions, startedAt: 100, endedAt: 1100, finalStatus: "COMPLETED",
  engine: "playwright", queueMode: "in-process", ...extra,
});

test("report uses measured sessions, requests, timings and failure details", () => {
  const result = report([
    { sessionId: "a", ok: true, contextIsolated: true, navigations: 1, loadDurationMs: 300,
      networkCount: 4, failedRequests: 0, transferredBytes: 100, perf: { ttfbMs: 100, cls: 0 },
      network: [{ method: "GET", url: "https://example.com/index", resourceType: "Document", status: 200, transferSize: 100 }] },
    { sessionId: "b", ok: false, navigations: 1, loadDurationMs: 900,
      networkCount: 2, failedRequests: 2, transferredBytes: 60, perf: { ttfbMs: 300, cls: 0.2 },
      network: [{ method: "GET", url: "https://example.com/api", resourceType: "Fetch/XHR", status: 503, transferSize: 60 }] },
    { sessionId: "c", ok: false, loadDurationMs: null, networkCount: 0, failedRequests: 0 },
  ]);
  assert.equal(result.summary.completedSessions, 3);
  assert.equal(result.summary.failedSessions, 2);
  assert.equal(result.summary.isolatedContextsVerified, 1);
  assert.equal(result.summary.successfulNavigations, 1);
  assert.equal(result.summary.observedNetworkRequests, 6);
  assert.equal(result.summary.httpErrorRatePct, 33.3);
  assert.equal(result.summary.avgLoadMs, 600);
  assert.equal(result.summary.p95LoadMs, 900);
  assert.equal(result.summary.transferredBytes, 160);
  assert.equal(result.frontendPerformance.ttfbMs, 200);
  assert.equal(result.frontendPerformance.cls, 0.1);
  assert.equal(result.frontendPerformance.inpMs, null);
  assert.equal(result.failedEndpoints[0].status, 503);
  assert.match(result.failedEndpoints[0].key, /GET.*example.com\/api/);
  assert.equal(result.resourceBreakdown[0].bytes, 100);
  assert.ok(result.thresholdViolations.length >= 3);
  assert.ok(result.limitations.length);
  assert.ok(result.recommendations.length);
});

test("missing measurements stay unknown and protocol traffic stays separate", () => {
  const result = report([], { k6Result: { executed: true, protocolVus: 2, metrics: { httpReqs: 8 } } });
  assert.equal(result.summary.avgLoadMs, null);
  assert.equal(result.summary.httpErrorRatePct, null);
  assert.equal(result.frontendPerformance.ttfbMs, null);
  assert.equal(result.summary.protocolVusExecuted, 2);
  assert.equal(result.summary.observedNetworkRequests, 0);
  assert.equal(result.k6Result.metrics.httpReqs, 8);
  assert.deepEqual(result.thresholdViolations, []);
});

test("CSV safely quotes captured fields, neutralizes formula injection and leaves unknown cells empty", () => {
  const csv = trafficReportToCsv({ sessions: [{ sessionId: "abc", deviceProfile: "desktop", error: 'quoted, "err"', loadDurationMs: null }, { sessionId: "=cmd", error: "@SUM(1,2)" }] });
  assert.match(csv, /^sessionId,deviceProfile/);
  assert.match(csv, /"quoted, ""err"""/);
  assert.match(csv, /'=cmd/);
  assert.match(csv, /"'@SUM\(1,2\)"/);
  assert.doesNotMatch(csv, /undefined|null/);
});
