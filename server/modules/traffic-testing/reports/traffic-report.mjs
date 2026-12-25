// Summarize measurements actually captured by the traffic engine.
// Browser sessions, HTTP requests and k6 protocol traffic are separate populations.
import { scrub } from "../../../inspect-utils.mjs";

const measured = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const values = (rows, pick) => rows.map(pick).filter(measured).sort((a, b) => a - b);
const sum = (rows, pick) => values(rows, pick).reduce((total, value) => total + value, 0);
const mean = (samples, precision = 0) => samples.length
  ? Number((samples.reduce((total, value) => total + value, 0) / samples.length).toFixed(precision))
  : null;
const percentile = (samples, p) => samples.length
  ? samples[Math.max(0, Math.ceil(samples.length * p) - 1)]
  : null;
const percent = (numerator, denominator) => denominator
  ? Number((100 * numerator / denominator).toFixed(1))
  : null;

export function buildTrafficReport({
  test, sessions = [], timeline = [], k6Result = null, startedAt, endedAt,
  finalStatus, engine, queueMode, autoStoppedReason = null,
}) {
  const completedSessions = sessions.length;
  const successful = sessions.filter((session) => session.ok === true);
  const failedSessions = completedSessions - successful.length;
  const loads = values(sessions, (session) => session.loadDurationMs);
  const observedNetworkRequests = sum(sessions, (session) => session.networkCount);
  const failedRequests = sum(sessions, (session) => session.failedRequests);
  const durationMs = measured(startedAt) && measured(endedAt)
    ? Math.max(0, endedAt - startedAt) : null;
  const summary = {
    plannedSessions: test.config?.plannedSessions ?? null,
    completedSessions,
    successfulSessions: successful.length,
    failedSessions,
    isolatedContextsVerified: sessions.filter((session) => session.contextIsolated === true).length,
    successfulNavigations: sum(successful, (session) => session.navigations),
    totalNavigations: sum(sessions, (session) => session.navigations),
    observedNetworkRequests,
    failedRequests,
    httpErrorRatePct: percent(failedRequests, observedNetworkRequests),
    navFailureRatePct: percent(failedSessions, completedSessions),
    transferredBytes: sum(sessions, (session) => session.transferredBytes),
    avgLoadMs: mean(loads),
    medianLoadMs: percentile(loads, 0.5),
    p95LoadMs: percentile(loads, 0.95),
    p99LoadMs: percentile(loads, 0.99),
    protocolVusExecuted: k6Result?.executed === true ? k6Result.protocolVus ?? null : 0,
    durationMs,
  };

  const frontendPerformance = Object.fromEntries(
    ["ttfbMs", "domContentLoadedMs", "fcpMs", "lcpMs", "cls", "longTaskCount"].map((key) => [
      key,
      mean(values(sessions, (session) => session.perf?.[key]), key === "cls" ? 3 : 0),
    ]),
  );
  // The collector does not measure INP; do not populate it with a synthetic value.
  frontendPerformance.inpMs = null;

  const resources = new Map();
  const failures = new Map();
  for (const session of sessions) {
    for (const request of session.network || []) {
      const type = request.resourceType || "Other";
      const resource = resources.get(type) || { type, count: 0, bytes: 0 };
      resource.count++;
      resource.bytes += measured(request.transferSize) ? request.transferSize : 0;
      resources.set(type, resource);
      if (!request.failed && !(request.status >= 400)) continue;
      const status = measured(request.status) ? request.status : 0;
      const key = scrub((request.method || "GET") + " " + (request.url || "(unknown)"));
      const id = JSON.stringify([key, status]);
      const row = failures.get(id) || {
        key: key + " [" + (status || "network error") + "]", status, count: 0,
        reason: scrub(request.failureReason || (status ? "HTTP " + status : "Network request failed")),
      };
      row.count++;
      failures.set(id, row);
    }
  }

  const thresholdViolations = [];
  const limits = test.config?.thresholds || {};
  function check(label, value, limit, unit) {
    if (measured(value) && measured(limit) && value > limit) {
      thresholdViolations.push(label + " " + value + unit + " exceeded " + limit + unit + ".");
    }
  }
  check("Session failure rate", summary.navFailureRatePct, limits.maxErrorRatePct, "%");
  check("HTTP request error rate", summary.httpErrorRatePct, limits.maxErrorRatePct, "%");
  check("Average load time", summary.avgLoadMs, limits.maxAvgLoadMs, " ms");
  check("P95 load time", summary.p95LoadMs, limits.maxP95Ms, " ms");
  if (autoStoppedReason) thresholdViolations.push(scrub(autoStoppedReason));

  const recommendations = [];
  if (failedSessions || failedRequests) {
    recommendations.push("Inspect failed navigation and request details; confirm the cause in the target server and browser logs.");
  }
  if (thresholdViolations.some((item) => /load time/i.test(item))) {
    recommendations.push("Investigate long requests and large resources before repeating the same authorized baseline.");
  }
  if (!completedSessions) {
    recommendations.push("No browser sessions completed; check the worker and browser engine before interpreting results.");
  }
  if (test.mode === "hybrid-k6" && k6Result?.executed !== true) {
    recommendations.push("Protocol load did not run successfully; review the k6 engine status separately.");
  }
  if (!recommendations.length) {
    recommendations.push("Compare this measured baseline against another authorized run with the same configuration; it does not establish production capacity.");
  }

  const limitations = [
    "Virtual browser sessions are not unique human visitors or unique IP addresses.",
    "These are laboratory measurements from the configured emulated device and worker, not real-user field metrics.",
    "Resource and failed-endpoint breakdowns use the retained network sample (up to 60 rows per session); session counters may include more observations.",
    "An HTTP error count includes failed network requests; it does not prove a server-side cause.",
    "INP is not measured; k6 protocol metrics, when available, are separate from browser metrics.",
  ];
  if (!completedSessions) limitations.push("No complete sessions were recorded; timings and rates with no samples are unavailable.");
  else if (loads.length < completedSessions) limitations.push("Load timing statistics exclude sessions without a measured load duration.");

  return {
    testId: test.id,
    projectId: test.projectId,
    name: test.name,
    targetUrl: test.targetUrl,
    mode: test.mode,
    status: finalStatus,
    engine,
    queueMode,
    startedAt,
    endedAt,
    deviceProfile: { id: test.config?.deviceProfile || "desktop", emulated: true },
    summary,
    frontendPerformance,
    resourceBreakdown: [...resources.values()].sort((a, b) => b.bytes - a.bytes),
    failedEndpoints: [...failures.values()].sort((a, b) => b.count - a.count),
    thresholdViolations,
    recommendations,
    limitations,
    timeline,
    sessions,
    k6Result,
    autoStoppedReason,
    sampleScreenshot: sessions.find((session) => session.screenshotBase64)?.screenshotBase64 ?? null,
  };
}

const columns = [
  "sessionId", "deviceProfile", "emulatedDevice", "contextIsolated", "ok", "status",
  "navigations", "loadDurationMs", "navWallMs", "networkCount", "failedRequests",
  "transferredBytes", "error", "startedAt", "endedAt",
];

function csvCell(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // Prevent spreadsheet formula execution when opening exported untrusted strings.
  if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function trafficReportToCsv(report) {
  return [columns.join(","), ...(report.sessions || []).map((row) =>
    columns.map((column) => csvCell(row[column])).join(","))]
    .join("\r\n") + "\r\n";
}
