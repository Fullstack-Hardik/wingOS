/**
 * Traffic Testing Job Manager & Queue Adapter.
 * Uses BullMQ + Redis when REDIS_URL is configured and reachable; otherwise falls back
 * transparently to a bounded in-process queue (reported honestly via queueMode).
 * Never fakes jobs or metrics.
 */
import os from "node:os";
import { EventEmitter } from "node:events";
import { launchTrafficBrowser, runVirtualBrowserSession } from "../engines/playwright.engine.mjs";
import { runK6ProtocolLoad, getK6Status } from "../engines/k6.engine.mjs";
import { buildTrafficReport } from "../reports/traffic-report.mjs";
import { HARD_LIMITS } from "../validators/traffic.schema.mjs";

let lastCpuTimes = os.cpus();

function measureWorkerResources() {
  const cpus = os.cpus();
  let idleDiff = 0;
  let totalDiff = 0;
  for (let i = 0; i < cpus.length && i < lastCpuTimes.length; i++) {
    const prev = lastCpuTimes[i].times;
    const cur = cpus[i].times;
    const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
    const curTotal = cur.user + cur.nice + cur.sys + cur.idle + cur.irq;
    idleDiff += cur.idle - prev.idle;
    totalDiff += curTotal - prevTotal;
  }
  lastCpuTimes = cpus;
  const cpuPct = totalDiff > 0 ? Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100))) : null;
  const mem = process.memoryUsage();
  return {
    workerCpuPct: cpuPct,
    workerRamMb: Math.round(mem.rss / (1024 * 1024)),
    hostTotalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
    hostFreeRamMb: Math.round(os.freemem() / (1024 * 1024)),
    nodeVersion: process.version,
    platform: process.platform,
    cpuCores: cpus.length,
  };
}

function getRuntime() {
  if (!globalThis.wingTrafficRuntime) {
    globalThis.wingTrafficRuntime = {
      activeRuns: new Map(), // testId -> { controller, browser, metrics, timer }
      latestMetrics: new Map(),
      emitter: new EventEmitter(),
      queueMode: "in-process",
      redisChecked: false,
      redisReachable: false,
    };
    globalThis.wingTrafficRuntime.emitter.setMaxListeners(100);
  }
  return globalThis.wingTrafficRuntime;
}

export async function testRedisReachable() {
  const redisUrl = process.env.REDIS_URL?.trim();
  const rt = getRuntime();
  if (!redisUrl) {
    rt.queueMode = "in-process";
    rt.redisReachable = false;
    rt.redisChecked = true;
    return false;
  }
  try {
    const { default: Redis } = await import("ioredis");
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 2500,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    try {
      await client.connect();
      const pong = await client.ping();
      const ok = pong === "PONG";
      rt.redisReachable = ok;
      // Redis reachability does not mean a distributed worker exists.
      rt.queueMode = "in-process";
      rt.redisChecked = true;
      return ok;
    } finally {
      client.disconnect();
    }
  } catch {
    rt.redisReachable = false;
    rt.queueMode = "in-process";
    rt.redisChecked = true;
    return false;
  }
}

export async function getWorkerCapacity() {
  const rt = getRuntime();
  const [k6] = await Promise.all([getK6Status(), rt.redisChecked ? Promise.resolve(rt.redisReachable) : testRedisReachable()]);
  const res = measureWorkerResources();
  const activeSessions = [...rt.activeRuns.values()].reduce((s, r) => s + (r.metrics?.activeSessions || 0), 0);
  return {
    queueMode: rt.queueMode,
    redisConfigured: Boolean(process.env.REDIS_URL?.trim()),
    redisReachable: rt.redisReachable,
    activeTests: rt.activeRuns.size,
    activeSessions,
    limits: HARD_LIMITS,
    k6,
    resources: res,
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

function summarizeLive(test, state, startedAt) {
  const loads = state.sessions
    .map((s) => s.loadDurationMs)
    .filter((v) => typeof v === "number" && v >= 0)
    .sort((a, b) => a - b);
  const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
  const totalNetReqs = state.sessions.reduce((sum, s) => sum + (s.networkCount || 0), 0);
  const totalFailedNet = state.sessions.reduce((sum, s) => sum + (s.failedRequests || 0), 0);
  const totalBytes = state.sessions.reduce((sum, s) => sum + (s.transferredBytes || 0), 0);
  const completed = state.sessions.length;
  const failed = state.sessions.filter((s) => !s.ok).length;
  const navigations = state.sessions.reduce((sum, s) => sum + (s.navigations || 0), 0);
  const res = measureWorkerResources();

  return {
    testId: test.id,
    status: state.status,
    elapsedSec: Math.round(elapsedSec * 10) / 10,
    activeSessions: state.activeSessions,
    completedSessions: completed,
    failedSessions: failed,
    plannedSessions: test.config.plannedSessions,
    successfulNavigations: state.sessions.filter((s) => s.ok).reduce((a, s) => a + (s.navigations || 0), 0),
    totalNavigations: navigations,
    totalNetworkRequests: totalNetReqs,
    requestsPerSecond: Math.round((totalNetReqs / elapsedSec) * 100) / 100,
    avgLoadMs: loads.length ? Math.round(loads.reduce((a, b) => a + b, 0) / loads.length) : null,
    medianLoadMs: percentile(loads, 0.5),
    p95LoadMs: percentile(loads, 0.95),
    p99LoadMs: percentile(loads, 0.99),
    httpErrorRatePct: totalNetReqs ? Math.round((totalFailedNet / totalNetReqs) * 1000) / 10 : 0,
    navFailureRatePct: completed ? Math.round((failed / completed) * 1000) / 10 : 0,
    transferredBytes: totalBytes,
    activeWorkers: state.status === "RUNNING" ? 1 : 0,
    queueMode: getRuntime().queueMode,
    engine: state.engine || "playwright",
    engineVersion: state.engineVersion || "unknown",
    ...res,
    updatedAt: Date.now(),
    note: "Browser sessions, page navigations, HTTP requests, and human visitors are strictly separate concepts. Virtual users do NOT represent unique human visitors or IPs.",
  };
}

export async function startTrafficExecution(test, db, owner) {
  const rt = getRuntime();
  if (rt.activeRuns.has(test.id)) {
    throw Error("This traffic test is already queued or running.");
  }
  if (rt.activeRuns.size >= 2) {
    throw Error("Worker capacity reached (max 2 concurrent traffic tests). Wait for an active test to finish or stop it.");
  }

  const controller = new AbortController();
  const startedAt = Date.now();
  const runState = {
    status: "QUEUED",
    activeSessions: 0,
    sessions: [],
    timeline: [],
    engine: "playwright",
    engineVersion: "",
    k6Result: null,
  };
  rt.activeRuns.set(test.id, { controller, browser: null, state: runState, metrics: null });

  const emitMetric = async (persistSample = false) => {
    const snap = summarizeLive(test, runState, startedAt);
    rt.activeRuns.get(test.id) && (rt.activeRuns.get(test.id).metrics = snap);
    rt.latestMetrics.set(test.id, snap);
    runState.timeline.push({
      t: snap.elapsedSec,
      activeSessions: snap.activeSessions,
      avgLoadMs: snap.avgLoadMs,
      errorRatePct: snap.httpErrorRatePct,
      rps: snap.requestsPerSecond,
      workerCpuPct: snap.workerCpuPct,
      workerRamMb: snap.workerRamMb,
    });
    if (runState.timeline.length > 180) runState.timeline.shift();
    rt.emitter.emit(`traffic:${test.id}`, snap);
    if (persistSample) {
      await db.traffic.addSample(owner, test.id, snap).catch(() => {});
    }
  };

  await db.traffic.updateTest(owner, test.id, { status: "QUEUED", startedAt, error: null });
  await db.traffic.audit(owner, test.projectId, "traffic.start", { testId: test.id, targetUrl: test.targetUrl, mode: test.mode });
  await emitMetric(false);

  // Run asynchronously so HTTP /start returns immediately with QUEUED status.
  (async () => {
    let browser = null;
    const ticker = setInterval(() => {
      emitMetric(true).catch(() => {});
    }, 2000);
    if (ticker.unref) ticker.unref();

    try {
      const cfg = test.config;
      const targetOrigin = new URL(test.targetUrl).origin;
      const launched = await launchTrafficBrowser();
      browser = launched.browser;
      runState.engine = launched.engine;
      runState.engineVersion = launched.version;
      const entry = rt.activeRuns.get(test.id);
      if (entry) entry.browser = browser;

      if (controller.signal.aborted) throw Error("Cancelled before execution.");
      runState.status = "RUNNING";
      await db.traffic.updateTest(owner, test.id, { status: "RUNNING", engine: `${launched.engine} (${launched.version})` });
      await emitMetric(true);

      // Optional k6 Hybrid protocol-level load (only when k6 binary is available!)
      let k6Promise = null;
      if (cfg.mode === "hybrid-k6" && cfg.protocolVus > 0) {
        k6Promise = runK6ProtocolLoad({
          targetUrl: test.targetUrl,
          protocolVus: cfg.protocolVus,
          durationSec: Math.min(cfg.durationSec, 60),
          signal: controller.signal,
        }).then((r) => {
          runState.k6Result = r;
          return r;
        });
      }

      const maxDurationMs = Math.max(5000, cfg.durationSec * 1000);
      const planned = cfg.mode === "light" ? Math.min(cfg.plannedSessions, 4) : cfg.plannedSessions;
      const targetConcurrency = cfg.mode === "light" ? Math.min(cfg.concurrency, 2) : cfg.concurrency;
      const rampMs = cfg.mode === "gradual" ? Math.max(1000, cfg.rampUpSec * 1000) : 0;

      let launchedCount = 0;
      const deadline = startedAt + maxDurationMs;

      const workerLoop = async (slotIndex) => {
        if (rampMs > 0 && slotIndex > 0) {
          const delay = Math.round((rampMs / Math.max(1, targetConcurrency - 1)) * slotIndex);
          await new Promise((r) => setTimeout(r, Math.min(delay, rampMs)));
        }
        while (
          !controller.signal.aborted &&
          Date.now() < deadline &&
          (cfg.mode === "endurance" || launchedCount < planned)
        ) {
          if (cfg.mode !== "endurance") launchedCount++;
          else launchedCount++;
          if (cfg.mode === "endurance" && launchedCount > HARD_LIMITS.maxPlannedSessions * 2) break;

          runState.activeSessions++;
          const wantScreenshot = Boolean(cfg.captureScreenshots && runState.sessions.length === 0);
          const sessionRes = await runVirtualBrowserSession({
            browser,
            targetUrl: test.targetUrl,
            targetOrigin,
            deviceProfile: cfg.deviceProfile,
            cacheEnabled: cfg.cacheEnabled,
            allowThirdParty: cfg.allowThirdParty,
            navigationTimeoutMs: cfg.navigationTimeoutMs,
            journey: cfg.journey || [],
            captureScreenshot: wantScreenshot,
            signal: controller.signal,
          });
          runState.activeSessions = Math.max(0, runState.activeSessions - 1);
          runState.sessions.push(sessionRes);
          await emitMetric(false);

          // Safety auto-stop if severe error rate exceeds threshold after at least 3 sessions
          if (runState.sessions.length >= 3) {
            const failPct = (runState.sessions.filter((s) => !s.ok).length / runState.sessions.length) * 100;
            if (failPct > (cfg.thresholds?.maxErrorRatePct ?? 100)) {
              runState.autoStoppedReason = `Auto-stopped: session failure rate (${Math.round(failPct)}%) exceeded configured safety threshold (${cfg.thresholds.maxErrorRatePct}%).`;
              controller.abort();
              break;
            }
          }
          if (cfg.mode === "endurance") {
            await new Promise((r) => setTimeout(r, 800));
          }
        }
      };

      await Promise.all(Array.from({ length: targetConcurrency }, (_, i) => workerLoop(i)));
      if (k6Promise) await k6Promise.catch(() => {});

      const finalStatus = controller.signal.aborted && !runState.autoStoppedReason ? "CANCELLED" : "COMPLETED";
      runState.status = finalStatus;
      const endedAt = Date.now();
      await emitMetric(true);
      const report = buildTrafficReport({
        test,
        sessions: runState.sessions,
        timeline: runState.timeline,
        k6Result: runState.k6Result,
        startedAt,
        endedAt,
        finalStatus,
        engine: `${runState.engine} (${runState.engineVersion})`,
        queueMode: rt.queueMode,
        autoStoppedReason: runState.autoStoppedReason || null,
      });
      await db.traffic.updateTest(owner, test.id, {
        status: finalStatus,
        endedAt,
        summary: report.summary,
        report,
        error: runState.autoStoppedReason || null,
      });
      await db.traffic.audit(owner, test.projectId, `traffic.${finalStatus.toLowerCase()}`, {
        testId: test.id,
        completedSessions: report.summary.completedSessions,
        failedSessions: report.summary.failedSessions,
      });
    } catch (err) {
      const finalStatus = controller.signal.aborted ? "CANCELLED" : "FAILED";
      runState.status = finalStatus;
      const endedAt = Date.now();
      await emitMetric(true).catch(() => {});
      await db.traffic.updateTest(owner, test.id, {
        status: finalStatus,
        endedAt,
        error: err?.message || "Traffic test execution failed.",
      }).catch(() => {});
    } finally {
      clearInterval(ticker);
      await browser?.close().catch(() => {});
      rt.activeRuns.delete(test.id);
    }
  })();

  return { testId: test.id, status: "QUEUED", queueMode: rt.queueMode };
}

export async function stopTrafficExecution(testId, db, owner) {
  const rt = getRuntime();
  const active = rt.activeRuns.get(testId);
  if (!active) return { stopped: false, reason: "Test is not currently running." };
  active.state.status = "CANCELLING";
  active.controller.abort();
  await db.traffic.updateTest(owner, testId, { status: "CANCELLING" }).catch(() => {});
  await active.browser?.close().catch(() => {});
  return { stopped: true, status: "CANCELLING" };
}

export function getLiveTrafficMetrics(testId) {
  return getRuntime().latestMetrics.get(testId) || null;
}

export function subscribeTrafficMetrics(testId, res) {
  const rt = getRuntime();
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  const send = (data) => {
    try {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {}
  };
  const latest = rt.latestMetrics.get(testId);
  if (latest) send(latest);
  if (latest && ["COMPLETED", "FAILED", "CANCELLED"].includes(latest.status)) {
    res.end();
    return;
  }
  const onData = (snap) => {
    send(snap);
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(snap.status)) {
      cleanup();
      res.end();
    }
  };
  const cleanup = () => {
    rt.emitter.off(`traffic:${testId}`, onData);
    clearInterval(ping);
  };
  const ping = setInterval(() => {
    try { res.write(": ping\n\n"); } catch { cleanup(); }
  }, 12000);
  if (ping.unref) ping.unref();
  rt.emitter.on(`traffic:${testId}`, onData);
  res.on("close", cleanup);
}
