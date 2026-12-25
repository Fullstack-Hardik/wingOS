import { randomUUID } from "node:crypto";
import { verifyTargetSchema, createTrafficTestSchema, HARD_LIMITS } from "../validators/traffic.schema.mjs";
import { generateVerificationToken, verifyTargetOwnership, normalizeOrigin } from "../security/target-verifier.mjs";
import {
  startTrafficExecution,
  stopTrafficExecution,
  getLiveTrafficMetrics,
  subscribeTrafficMetrics,
  getWorkerCapacity,
} from "../queues/job-manager.mjs";
import { trafficReportToCsv } from "../reports/traffic-report.mjs";
import { askAiPlanner, askAiExecutor } from "../../../integrations.mjs";
import { validateOutboundUrl, isLoopbackHost } from "../../../net-guard.mjs";
import { local } from "../../../db.mjs";

export async function handleTrafficRoute({ path, method, req, res, reqUrl, body, db, owner, sendJson, fail, allow, many }) {
  // Capacity & engine status
  if (path === "traffic/capacity" && method === "GET") {
    return sendJson(res, await getWorkerCapacity());
  }

  // List verified targets for a project
  if (path === "traffic/verify-target" && method === "GET") {
    const projectId = reqUrl.searchParams.get("projectId") || "";
    if (projectId && !(await db.projects.get(owner, projectId))) return fail("Project not found.", 404);
    const targets = await db.traffic.listVerifiedTargets(owner, projectId || null);
    return sendJson(res, { targets, localRunnerAvailable: local });
  }

  // Generate verification token or verify ownership (HTTP well-known, DNS TXT, or local runner)
  if (path === "traffic/verify-target" && method === "POST") {
    if (!(await allow("traffic-verify", owner, 25))) return many();
    const parsed = verifyTargetSchema.safeParse(body);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message || "Invalid verification payload.", 400);
    const { projectId, url, method: vMethod, action } = parsed.data;
    const project = await db.projects.get(owner, projectId);
    if (!project) return fail("Project not found.", 404);

    let safe;
    try {
      safe = await validateOutboundUrl(url, { allowLoopback: local });
    } catch (e) {
      return fail(e.message, 400);
    }
    const targetOrigin = normalizeOrigin(safe.href);

    if (action === "generate") {
      const token = generateVerificationToken();
      const record = await db.traffic.upsertVerification(owner, {
        id: randomUUID(),
        projectId,
        origin: targetOrigin,
        url: safe.href,
        method: vMethod,
        token,
        verified: false,
        evidence: "Pending verification",
      });
      return sendJson(res, {
        target: record,
        instructions: {
          http: `Place "${token}" at ${targetOrigin}/.well-known/wingos-verify.txt (HTTP 200 text/plain).`,
          dns: `Add a DNS TXT record on _wingos-verify.${safe.hostname} with value "${token}".`,
          local: local
            ? "Localhost verified directly inside your local WingOS runner."
            : "Localhost testing is unavailable from hosted cloud workers.",
        },
      });
    }

    try {
      const existing = await db.traffic.getVerification(owner, projectId, targetOrigin);
      const tokenToCheck = existing?.token || "";
      if (vMethod !== "local" && (!tokenToCheck || existing.method !== vMethod || (parsed.data.token && parsed.data.token !== tokenToCheck))) {
        return fail("Create a new proof for this project, address and verification method.", 409);
      }
      const verified = await verifyTargetOwnership(safe.href, vMethod, tokenToCheck);
      const saved = await db.traffic.upsertVerification(owner, {
        id: existing?.id || randomUUID(),
        projectId,
        origin: targetOrigin,
        url: safe.href,
        method: vMethod,
        token: tokenToCheck || "local",
        verified: true,
        evidence: verified.evidence,
        verifiedAt: verified.verifiedAt,
      });
      await db.traffic.audit(owner, projectId, "traffic.verify_target", {
        origin: targetOrigin,
        method: vMethod,
        verified: true,
      });
      return sendJson(res, { target: saved });
    } catch (e) {
      await db.traffic.audit(owner, projectId, "traffic.verify_target_failed", {
        origin: targetOrigin,
        method: vMethod,
        error: e.message,
      }).catch(() => {});
      return fail(e.message || "Target ownership verification failed.", 403);
    }
  }

  // Create DRAFT traffic test (enforces verified target!)
  if (path === "traffic/tests" && method === "POST") {
    if (!(await allow("traffic-create", owner, 25))) return many();
    const parsed = createTrafficTestSchema.safeParse(body);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message || "Invalid traffic test configuration.", 400);
    const data = parsed.data;
    const project = await db.projects.get(owner, data.projectId);
    if (!project) return fail("Project not found.", 404);

    let safe;
    try {
      safe = await validateOutboundUrl(data.targetUrl, { allowLoopback: local });
    } catch (e) {
      return fail(e.message, 400);
    }
    const targetOrigin = normalizeOrigin(safe.href);
    const verified = await db.traffic.getVerification(owner, data.projectId, targetOrigin);
    if (!verified || !verified.verified) {
      return fail(
        `Target origin ${targetOrigin} is NOT verified. Verify ownership (${isLoopbackHost(safe.hostname) ? "local runner" : "HTTP well-known or DNS TXT"}) before creating a traffic test.`,
        403,
      );
    }

    // Idempotency check
    if (data.idempotencyKey) {
      const existingTests = await db.traffic.listTests(owner, data.projectId);
      const dup = existingTests.find((t) => t.idempotencyKey === data.idempotencyKey);
      if (dup) return sendJson(res, { test: dup, deduplicated: true });
    }

    const created = await db.traffic.createTest(owner, {
      id: randomUUID(),
      projectId: data.projectId,
      name: data.name,
      targetUrl: safe.href,
      mode: data.mode,
      status: "DRAFT",
      idempotencyKey: data.idempotencyKey || "",
      config: {
        mode: data.mode,
        concurrency: Math.min(data.concurrency, HARD_LIMITS.maxConcurrency),
        plannedSessions: Math.min(data.plannedSessions, HARD_LIMITS.maxPlannedSessions),
        durationSec: Math.min(data.durationSec, HARD_LIMITS.maxDurationSec),
        rampUpSec: data.rampUpSec,
        navigationTimeoutMs: data.navigationTimeoutMs,
        deviceProfile: data.deviceProfile,
        cacheEnabled: data.cacheEnabled,
        allowThirdParty: data.allowThirdParty,
        captureScreenshots: data.captureScreenshots,
        protocolVus: data.protocolVus,
        journey: data.journey,
        thresholds: data.thresholds,
      },
    });
    return sendJson(res, { test: created }, 201);
  }

  // List traffic tests
  if (path === "traffic/tests" && method === "GET") {
    const projectId = reqUrl.searchParams.get("projectId") || null;
    if (projectId && !(await db.projects.get(owner, projectId))) return fail("Project not found.", 404);
    const tests = await db.traffic.listTests(owner, projectId);
    return sendJson(res, { tests });
  }

  // Single test operations
  const testIdMatch = path.match(/^traffic\/tests\/([a-f0-9-]{36})$/);
  if (testIdMatch && method === "GET") {
    const test = await db.traffic.getTest(owner, testIdMatch[1]);
    if (!test) return fail("Traffic test not found.", 404);
    return sendJson(res, { test, live: getLiveTrafficMetrics(test.id) });
  }
  if (testIdMatch && method === "DELETE") {
    const removed = await db.traffic.removeTest(owner, testIdMatch[1]);
    return removed ? sendJson(res, { ok: true }) : fail("Traffic test not found.", 404);
  }

  const startMatch = path.match(/^traffic\/tests\/([a-f0-9-]{36})\/start$/);
  if (startMatch && method === "POST") {
    if (!(await allow("traffic-start", owner, 12))) return many();
    const test = await db.traffic.getTest(owner, startMatch[1]);
    if (!test) return fail("Traffic test not found.", 404);
    if (!["DRAFT", "FAILED", "CANCELLED", "COMPLETED"].includes(test.status)) {
      return fail(`Cannot start test in state ${test.status}.`, 409);
    }
    const targetOrigin = normalizeOrigin(test.targetUrl);
    const verified = await db.traffic.getVerification(owner, test.projectId, targetOrigin);
    if (!verified?.verified) {
      return fail("Target verification is no longer valid. Re-verify target before starting.", 403);
    }
    try {
      const started = await startTrafficExecution(test, db, owner);
      return sendJson(res, started, 202);
    } catch (e) {
      return fail(e.message, 409);
    }
  }

  const stopMatch = path.match(/^traffic\/tests\/([a-f0-9-]{36})\/stop$/);
  if (stopMatch && method === "POST") {
    const test = await db.traffic.getTest(owner, stopMatch[1]);
    if (!test) return fail("Traffic test not found.", 404);
    const stopped = await stopTrafficExecution(test.id, db, owner);
    return sendJson(res, stopped);
  }

  const metricsMatch = path.match(/^traffic\/tests\/([a-f0-9-]{36})\/metrics$/);
  if (metricsMatch && method === "GET") {
    const test = await db.traffic.getTest(owner, metricsMatch[1]);
    if (!test) return fail("Traffic test not found.", 404);
    if (
      reqUrl.searchParams.get("stream") === "1" ||
      String(req.headers.accept || "").includes("text/event-stream")
    ) {
      subscribeTrafficMetrics(test.id, res);
      return;
    }
    const samples = await db.traffic.listSamples(owner, test.id, 100);
    return sendJson(res, {
      testId: test.id,
      status: test.status,
      live: getLiveTrafficMetrics(test.id),
      samples,
    });
  }

  const reportMatch = path.match(/^traffic\/tests\/([a-f0-9-]{36})\/report$/);
  if (reportMatch && method === "GET") {
    const test = await db.traffic.getTest(owner, reportMatch[1]);
    if (!test) return fail("Traffic test not found.", 404);
    if (!test.report) return fail("Report not ready yet — test has not completed.", 404);
    return sendJson(res, { report: test.report });
  }

  const exportMatch = path.match(/^traffic\/tests\/([a-f0-9-]{36})\/export$/);
  if (exportMatch && method === "GET") {
    const test = await db.traffic.getTest(owner, exportMatch[1]);
    if (!test) return fail("Traffic test not found.", 404);
    if (!test.report) return fail("No completed report to export.", 404);
    const fmt = (reqUrl.searchParams.get("format") || "json").toLowerCase();
    if (fmt === "csv") {
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="wingos-traffic-${test.id.slice(0, 8)}.csv"`,
        "Cache-Control": "private, no-store",
      });
      res.end(trafficReportToCsv(test.report));
      return;
    }
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="wingos-traffic-${test.id.slice(0, 8)}.json"`,
      "Cache-Control": "private, no-store",
    });
    res.end(JSON.stringify(test.report, null, 2));
    return;
  }

  // AI Planner & Executor integration for Traffic Testing (strictly read-only advisory!)
  if (path === "traffic/ai-plan" && method === "POST") {
    if (!(await allow("traffic-ai", owner, 12))) return many();
    const project = body?.projectId ? await db.projects.get(owner, body.projectId) : null;
    try {
      const result = await askAiPlanner({
        project: { name: project?.name || "Target App", envType: project?.envType || "local", url: body?.targetUrl || project?.url },
        telemetrySummary: {
          objective: String(body?.objective || "Establish a conservative browser baseline").slice(0, 300),
          maxLimits: HARD_LIMITS,
          recommendedModes: ["light", "concurrent", "gradual", "endurance", "journey", "hybrid-k6"],
        },
        findings: [],
        missingInfo: ["No arbitrary scripts allowed; recommend conservative concurrency <= 4."],
      });
      return sendJson(res, result);
    } catch (e) {
      return fail(e.message || "AI Planner unavailable.", 502);
    }
  }

  if (path === "traffic/ai-analyze" && method === "POST") {
    if (!(await allow("traffic-ai", owner, 12))) return many();
    const test = body?.testId ? await db.traffic.getTest(owner, body.testId) : null;
    if (!test?.report) return fail("Run and complete a traffic test before AI report analysis.", 400);
    const rep = test.report;
    try {
      const result = await askAiExecutor({
        project: { name: test.name, envType: "traffic-test" },
        plan: `Traffic test mode=${test.mode}, target=${test.targetUrl}. Separate confirmed measurements from hypotheses.`,
        findings: [
          {
            title: `Sessions: ${rep.summary.completedSessions} done, ${rep.summary.failedSessions} failed`,
            severity: rep.summary.failedSessions > 0 ? "high" : "info",
            evidence: `avgLoad=${rep.summary.avgLoadMs}ms, p95=${rep.summary.p95LoadMs}ms, httpErrRate=${rep.summary.httpErrorRatePct}%, bytes=${rep.summary.transferredBytes}`,
            suggestedFix: rep.recommendations.join(" "),
          },
          ...rep.failedEndpoints.slice(0, 5).map((e) => ({
            title: `Failed endpoint ${e.key}`,
            severity: "high",
            evidence: `status=${e.status}, count=${e.count}, reason=${e.reason}`,
            suggestedFix: "Investigate server response and CORS/routing.",
          })),
        ],
        question: "Analyze these actual measured traffic test results: explain what failed, where, possible causes (separate confirmed facts from hypotheses), fixes, and whether another test is needed.",
      });
      return sendJson(res, result);
    } catch (e) {
      return fail(e.message || "AI Executor unavailable.", 502);
    }
  }

  return false;
}
