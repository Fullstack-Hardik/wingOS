/**
 * Grafana k6 Runtime Integration Adapter.
 * k6 uses its own Go-based JS runtime — NOT an ordinary Node.js package.
 * Detects local k6 binary cleanly and generates safe templated scripts without
 * allowing arbitrary user-supplied JS execution.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

const execFileAsync = promisify(execFile);

let cachedStatus = null;

export async function getK6Status(force = false) {
  if (!force && cachedStatus && Date.now() - cachedStatus.checkedAt < 60000) {
    return cachedStatus;
  }
  try {
    const { stdout } = await execFileAsync("k6", ["version"], { timeout: 4000 });
    cachedStatus = {
      available: true,
      version: String(stdout || "").trim().split("\n")[0],
      checkedAt: Date.now(),
    };
  } catch {
    cachedStatus = {
      available: false,
      version: null,
      reason: "k6 binary not found on PATH. Install Grafana k6 to enable Hybrid protocol+browser tests.",
      checkedAt: Date.now(),
    };
  }
  return cachedStatus;
}

/**
 * Generates a safe templated k6 script (zero user JS injection).
 */
export function buildSafeK6Script({ targetUrl, protocolVus = 2, durationSec = 15 }) {
  const safeUrl = JSON.stringify(String(targetUrl));
  const safeVus = Math.max(1, Math.min(10, Number(protocolVus) || 2));
  const safeDur = Math.max(5, Math.min(120, Number(durationSec) || 15));
  return `import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  vus: ${safeVus},
  duration: '${safeDur}s',
  thresholds: { http_req_failed: ['rate<0.5'] },
};

export default function () {
  const res = http.get(${safeUrl}, { headers: { 'User-Agent': 'WingOS-k6-Hybrid/1.0' } });
  check(res, { 'status 2xx/3xx': (r) => r.status >= 200 && r.status < 400 });
  sleep(1);
}
`;
}

export async function runK6ProtocolLoad({ targetUrl, protocolVus, durationSec, signal }) {
  const status = await getK6Status();
  if (!status.available) {
    return { executed: false, available: false, reason: status.reason };
  }
  const scriptFile = join(tmpdir(), `wingos-k6-${randomUUID()}.js`);
  const summaryFile = join(tmpdir(), `wingos-k6-sum-${randomUUID()}.json`);
  try {
    writeFileSync(scriptFile, buildSafeK6Script({ targetUrl, protocolVus, durationSec }), "utf8");
    await execFileAsync(
      "k6",
      ["run", "--summary-export", summaryFile, scriptFile],
      { timeout: (durationSec + 20) * 1000, signal },
    );
    const { readFileSync } = await import("node:fs");
    const summary = JSON.parse(readFileSync(summaryFile, "utf8"));
    return {
      executed: true,
      available: true,
      version: status.version,
      protocolVus,
      metrics: {
        httpReqs: summary?.metrics?.http_reqs?.values?.count ?? 0,
        httpReqRate: Math.round((summary?.metrics?.http_reqs?.values?.rate ?? 0) * 100) / 100,
        failedRate: Math.round((summary?.metrics?.http_req_failed?.values?.rate ?? 0) * 10000) / 100,
        avgMs: Math.round(summary?.metrics?.http_req_duration?.values?.avg ?? 0),
        p95Ms: Math.round(summary?.metrics?.http_req_duration?.values?.["p(95)"] ?? 0),
      },
    };
  } catch (err) {
    return { executed: false, available: true, error: err.message || "k6 run failed" };
  } finally {
    try { unlinkSync(scriptFile); } catch {}
    try { unlinkSync(summaryFile); } catch {}
  }
}
