import test from "node:test";
import assert from "node:assert/strict";
import { classifyProviderError, isAdminUser, getApiHealthInventory } from "../modules/health/api-health.mjs";
import { shouldAllowTrafficSubrequest, generateVerificationToken } from "../modules/traffic-testing/security/target-verifier.mjs";
import { journeyStepSchema, createTrafficTestSchema } from "../modules/traffic-testing/validators/traffic.schema.mjs";
import { buildSafeK6Script } from "../modules/traffic-testing/engines/k6.engine.mjs";
import { trafficReportToCsv } from "../modules/traffic-testing/reports/traffic-report.mjs";
import { createJob, updateJobStage, finishJob, getJob } from "../modules/jobs/lifecycle.mjs";

test("classifyProviderError distinguishes quota vs rate limit vs auth vs permissions vs timeout", () => {
  const auth = classifyProviderError("RapidAPI Postman", {
    status: 401,
    bodyText: '{"error":{"message":"Invalid API Key","name":"AuthenticationError"}}',
  });
  assert.equal(auth.category, "Authentication Failed");
  assert.match(auth.message, /RapidAPI Postman/);

  const quota = classifyProviderError("YouTube Data API v3", {
    status: 403,
    bodyText: '{"error":{"errors":[{"reason":"quotaExceeded"}]}}',
  });
  assert.equal(quota.category, "Quota Exhausted");
  assert.equal(quota.healthStatus, "Quota Exhausted");
  assert.match(quota.message, /YouTube Data API v3/);

  const rl = classifyProviderError("Groq AI Planner", {
    status: 429,
    headers: { "retry-after": "12" },
    bodyText: "Too many requests",
  });
  assert.equal(rl.category, "Rate Limited");
  assert.equal(rl.retryAfter, "12");

  const perm = classifyProviderError("GitHub API", { status: 403, bodyText: "Forbidden" });
  assert.equal(perm.category, "Missing Permissions");

  const bill = classifyProviderError("Upstream API", { status: 402, bodyText: "Payment Required" });
  assert.equal(bill.category, "Billing / Subscription");

  const timeout = classifyProviderError("RapidAPI News", { error: Object.assign(new Error("timed out"), { name: "TimeoutError" }) });
  assert.equal(timeout.category, "Timeout");

  const outage = classifyProviderError("Groq AI Executor", { status: 503, bodyText: "Service Unavailable" });
  assert.equal(outage.category, "Provider Outage");
});

test("isAdminUser strictly enforces ADMIN_EMAILS allowlist and inventory leaks no keys", () => {
  const prev = process.env.ADMIN_EMAILS;
  try {
    delete process.env.ADMIN_EMAILS;
    assert.equal(isAdminUser({ email: "owner@example.com" }), false);

    process.env.ADMIN_EMAILS = "admin@example.com, ops@example.com";
    assert.equal(isAdminUser({ email: "ADMIN@example.com" }), true);
    assert.equal(isAdminUser({ email: "user@example.com" }), false);

    const inv = getApiHealthInventory();
    assert.ok(inv.length >= 10);
    const serialized = JSON.stringify(inv);
    assert.ok(!/gsk_|AIzaSy|GOCSPX/.test(serialized), "API health inventory must never contain keys");
  } finally {
    if (prev === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prev;
  }
});

test("traffic security guards block metadata IPs, private IPs, third parties, and destructive journey actions", () => {
  assert.match(generateVerificationToken(), /^wingos-verify=[a-f0-9]{32}$/);
  assert.equal(shouldAllowTrafficSubrequest("https://example.com/app.js", "https://example.com").allow, true);
  assert.equal(shouldAllowTrafficSubrequest("https://cdn.other.com/x.js", "https://example.com", { allowThirdParty: false }).allow, false);
  assert.equal(shouldAllowTrafficSubrequest("https://cdn.other.com/x.js", "https://example.com", { allowThirdParty: true }).allow, true);
  assert.equal(shouldAllowTrafficSubrequest("http://169.254.169.254/latest/meta-data", "https://example.com", { allowThirdParty: true, allowLoopback: false }).allow, false);
  assert.equal(shouldAllowTrafficSubrequest("http://10.0.0.1/admin", "https://example.com", { allowThirdParty: true, allowLoopback: false }).allow, false);
  assert.equal(shouldAllowTrafficSubrequest("http://127.0.0.1:4000/health", "https://example.com", { allowThirdParty: true, allowLoopback: false }).allow, false);

  assert.equal(journeyStepSchema.safeParse({ type: "scroll", value: "600" }).success, true);
  assert.equal(journeyStepSchema.safeParse({ type: "click", target: "#delete-account" }).success, false);
  assert.equal(journeyStepSchema.safeParse({ type: "click", target: ".checkout-btn" }).success, false);
  assert.equal(journeyStepSchema.safeParse({ type: "search", target: "input[name=password]", value: "abc" }).success, false);

  assert.equal(
    createTrafficTestSchema.safeParse({
      projectId: "11111111-1111-4111-8111-111111111111",
      name: "Over Limit",
      targetUrl: "https://example.com",
      concurrency: 99,
    }).success,
    false,
  );
});

test("k6 script builder escapes target safely and CSV export formats cleanly", () => {
  const script = buildSafeK6Script({ targetUrl: 'https://example.com/a"b', protocolVus: 3, durationSec: 10 });
  assert.match(script, /vus: 3/);
  assert.match(script, /https:\/\/example\.com\/a\\"b/);

  const csv = trafficReportToCsv({
    sessions: [
      {
        sessionId: "abc",
        deviceProfile: "desktop",
        emulatedDevice: true,
        contextIsolated: true,
        ok: true,
        status: 200,
        navigations: 1,
        loadDurationMs: 420,
        navWallMs: 440,
        networkCount: 5,
        failedRequests: 0,
        transferredBytes: 12000,
        error: 'quoted, "err"',
        startedAt: 1,
        endedAt: 2,
      },
    ],
  });
  assert.match(csv, /sessionId,deviceProfile/);
  assert.match(csv, /"quoted, ""err"""/);
});

test("execution lifecycle tracks stages and enforces owner isolation", () => {
  const job = createJob("owner-a", "performance-audit", { url: "https://example.com" });
  assert.equal(job.status, "QUEUED");
  updateJobStage(job.id, "Running Lighthouse", "RUNNING");
  finishJob(job.id, "COMPLETED");
  const read = getJob("owner-a", job.id);
  assert.equal(read.status, "COMPLETED");
  assert.equal(read.stages.length, 3);
  assert.equal(getJob("owner-b", job.id), null);
});
