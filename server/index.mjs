import {reviewGuide} from "./review-guides.mjs";
import helmet from "helmet";
import { boundedKnowledge, chooseSourceCandidates, sourceExcerpt } from "./ai-project-context.mjs";
import { executeServerApiRequest, withSlot } from "./api-runner.mjs";
import { readReport } from "./lighthouse-reports.mjs";
import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  local,
  database,
  origin,
  ready,
  dbMode,
  missingAuth,
  providers,
  googleSearchEngineId,
  clientIP,
  isAllowedOrigin,
} from "./db.mjs";
import {
  analyzeUrlServer,
  fetchRealtimeNews,
  callRapidApiPostman,
  repoSlug,
  fetchGitHubRepoRoutes,
  fetchGitHubRevision,
  fetchGitHubBranches,
  fetchGitHubTreeAll,
  fetchGitHubFileContent,
  getLatestCommit,
  askGroqDualAgent,
  askAiPlanner,
  askAiExecutor,
  agentHealth,
  searchYouTube,
  getYouTubeVideo,
  getYouTubeDownloadLinks,
} from "./integrations.mjs";
import { runDeepWebsiteInspection, getInspectionQueueStatus } from "./inspector-engine.mjs";
import { runDeepSeoAnalysis, analyzeSiteContent } from "./seo-engine.mjs";
import { scanNetwork } from "./network-scan.mjs";
import { runLighthouseAudit, runFullWebsiteAudit } from "./audit-engine.mjs";
import { inspectSslCertificate } from "./modules/monitoring/ssl-check.mjs";
import { runSecurityAnalysisForOwner, getInstalledAnalyzerInventory } from "./security-analysis.mjs";
import { isAdminUser, getApiHealthInventory, runProviderHealthCheck } from "./modules/health/api-health.mjs";
import { createJob, updateJobStage, finishJob, getJob, subscribeJob } from "./modules/jobs/lifecycle.mjs";

import { testRedisReachable } from "./modules/traffic-testing/queues/job-manager.mjs";
const inspectionJobs = new Map();
const repairCache = new Map();

function inspectionBusy(owner) {
  for (const [id, job] of inspectionJobs) {
    const age = Date.now() - job.created;
    if (job.state === "running" && age > 210000) {
      Object.assign(job, { state: "failed", error: "Analysis timed out. Retry on a smaller page." });
    }
    if (age > 600000) inspectionJobs.delete(id);
  }
  if (inspectionJobs.size >= 30) {
    const oldest = [...inspectionJobs].find(([, job]) => job.state !== "running");
    if (oldest) inspectionJobs.delete(oldest[0]);
  }
  return inspectionJobs.size >= 30 || [...inspectionJobs.values()].some(j => j.owner === owner && j.state === "running");
}

// Preserve synchronous clients while allowing the workspace to poll short requests.
async function respondToAudit(res, job, background, run) {
  const entry = { key: job.meta.key, owner: job.owner, created: Date.now(), state: "running" };
  const store = background ? (await database()).auditJobs : null;
  async function save(state, result, error) {
    if (!store) return;
    try { await store.save(job.id, job.owner, state, result, error); }
    catch { console.warn("[audit] checkpoint unavailable"); }
  }
  if (background) {
    inspectionJobs.set(job.id, entry);
    setTimeout(()=>inspectionJobs.delete(job.id),600000).unref();
    await save("running");
    sendJson(res, { id: job.id, state: "running" }, 202);
  }
  try {
    const result = await run(partial => {
      entry.partial = partial;
      return save("partial", partial);
    });
    delete entry.partial;
    if (!background) return sendJson(res, result);
    await save("done",result?.capture ? {capture:{...result.capture,preview:undefined,console:[],partial:true},warning:"Recovered network and DOM only. Screenshot and console were not persisted."} : result);
    Object.assign(entry, { result, state: "done" });
  } catch (error) {
    console.error("[audit]", job.type, error.name, error.code || "failed");
    const message = "Audit could not finish. Check the public URL and retry when the browser worker is available.";
    finishJob(job.id, "FAILED", message);
    if (!background) return sendJson(res, { error: message }, 502);
    if (entry.partial) {
      Object.assign(entry, { result: entry.partial, state: "done" });
      return save("done", entry.result);
    }
    Object.assign(entry, { error: message, state: "failed" });
    await save("failed",null,message);
  }
}
import { buildMonitoringSdkSource, buildIntegrationPrompt, WINGOS_SDK_VERSION } from "./sdk-snippet.mjs";
import {
  getBrowserEngineStatus,
  startBrowserSession,
  runBrowserAction,
  captureBrowserFrame,
  closeBrowserSession,
} from "./browser-session.mjs";
import { target, apiTarget, safeNextPath, scrub } from "./inspect-utils.mjs";

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");

function modelModes(){
  return {
    fast: { model: "openai/gpt-oss-20b", maxTokens: 520 },
    balanced: { model: process.env.GROQ_WRITER_MODEL?.trim() || "qwen/qwen3.8-27b", maxTokens: 1050 },
    deep: { model: process.env.GROQ_PLANNER_MODEL?.trim() || "openai/gpt-oss-120b", maxTokens: 1850 },
  };
}

function sendJson(res, body, status = 200, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ...(status === 429 ? { "Retry-After": res.getHeader("Retry-After") || "60" } : {}),
    ...extraHeaders,
  });
  res.end(payload);
}

function applyCors(req, res) {
  res.setHeader("Vary", "Origin");
  const reqOrigin = req.headers.origin;
  if (reqOrigin && isAllowedOrigin(reqOrigin)) {
    res.setHeader("Access-Control-Allow-Origin", reqOrigin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type,Authorization,X-Requested-With,Cache-Control",
    );
    res.setHeader(
      "Access-Control-Expose-Headers",
      "X-Wing-Url,X-Wing-Title,Server-Timing,Retry-After",
    );
    res.setHeader("Access-Control-Max-Age", "600");
  }
}

async function readJsonBody(req, maxBytes = 65536) {
  const ct = String(req.headers["content-type"] || "");
  if (!/^application\/json(?:\s*;|$)/i.test(ct)) {
    throw Error("JSON content-type required.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Error("Payload too large.");
    chunks.push(chunk);
  }
  if (!size) throw Error("Missing JSON body.");
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function toWebHeaders(nodeHeaders) {
  const h = new Headers();
  for (const [k, v] of Object.entries(nodeHeaders)) {
    if (Array.isArray(v)) {
      for (const item of v) h.append(k, item);
    } else if (v !== undefined) {
      h.set(k, String(v));
    }
  }
  return h;
}

function pipeWebResponse(res, webRes) {
  res.statusCode = webRes.status;
  const setCookies =
    typeof webRes.headers.getSetCookie === "function"
      ? webRes.headers.getSetCookie()
      : [];
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    res.setHeader(key, value);
  });
  if (setCookies.length) {
    res.setHeader("Set-Cookie", setCookies);
  }
  webRes.arrayBuffer().then((buf) => res.end(Buffer.from(buf)));
}

const projectSchema = z.object({
  name: z.string().trim().min(1).max(64),
  url: z.string().trim().max(1800).default(""),
  repo: z.string().trim().max(160).optional().default(""),
  envType: z.enum(["local", "staging", "production"]).optional().default("local"),
  description: z.string().trim().max(240).optional().default(""),
  authorized: z.boolean().optional(),
}).strict();

const count = z.number().int().min(0).max(50000);
const aiSchema = z.object({
  statusGroups: z.array(z.object({
    status: z.number().int().min(0).max(599),
    method: z.string().transform(m => /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)$/.test(m) ? m : "OTHER"),
    ms: z.number().nonnegative().nullable(),
  })).max(12).default([]),
  checks: z.array(z.enum(["missing_title","missing_description","missing_viewport","missing_alt","missing_h1","missing_csp","missing_hsts","console_errors","slow_requests","route_match"])).max(10).default([]),
  question: z.string().trim().min(1).max(1000),
  includeNews: z.boolean().optional().default(false),
  newsQuery: z.string().trim().max(80).optional().default(""),
  summary: z.object({
    requests: count,
    failed: count,
    slow: count,
    errors: count,
    routes: count,
    notes: count,
    statuses: z.array(z.number().int().min(0).max(599)).max(30),
  }),
});

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name || "",
    email: u.email || "",
    image: u.image || "",
    isAdmin: isAdminUser(u),
  };
}

function getRequestOrigin(req) {
  const headerOrigin = req.headers.origin;
  if (headerOrigin && isAllowedOrigin(headerOrigin)) {
    return String(headerOrigin).replace(/\/+$/, "");
  }
  return origin;
}

const runnerHeaders = helmet({ strictTransportSecurity: false });
if (process.env.WINGOS_MEMORY_LOG === "1") {
  setInterval(() => {
    const { rss, heapUsed, external, arrayBuffers } = process.memoryUsage();
    console.info(JSON.stringify({ event: "api-memory", rss, heapUsed, external, arrayBuffers }));
  }, 60000).unref();
}
const sdkSource = buildMonitoringSdkSource();
const sdkTag = '"' + createHash("sha256").update(sdkSource).digest("hex") + '"';
const server = createServer(async (req, res) => {
  const reqStart = performance.now();
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  applyCors(req, res);

  if (req.method === "OPTIONS") {
    const reqMethod = req.headers["access-control-request-method"];
    if (
      (req.headers.origin && !isAllowedOrigin(req.headers.origin)) ||
      (reqMethod && !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(reqMethod))
    ) {
      return sendJson(res, { error: "Origin not allowed." }, 403);
    }
    res.writeHead(204);
    res.end();
    return;
  }

  let reqUrl;
  try {
    reqUrl = new URL(req.url || "/", "http://localhost");
  } catch {
    return sendJson(res, { error: "Invalid request URL." }, 400);
  }
  const method = req.method || "GET";

  // Health check
  if (reqUrl.pathname === "/health" && method === "GET") {
    return sendJson(res, { ok: true, service: "wingos-server", dbMode, ready });
  }

  if (!reqUrl.pathname.startsWith("/api/")) {
    return sendJson(res, { error: "Not found. Use /api/* endpoints." }, 404);
  }

  const path = reqUrl.pathname.slice("/api/".length).replace(/\/+$/, "");
  if (path === "proxy-request") {
    try {
      await new Promise((resolve, reject) => runnerHeaders(req, res, error => error ? reject(error) : resolve()));
    } catch {
      return sendJson(res, { error: "Unable to set API response headers." }, 500);
    }
  }
  const fail = (error, status = 400) => sendJson(res, { error }, status);
  const many = () => fail("Too many requests. Try again in a minute.", 429);

  // Public config & browser engine status (no secrets leaked)
  if (path === "config" && method === "GET") {
    const browserEngine = await getBrowserEngineStatus();
    return sendJson(res, {
      ready,
      authOrigin: origin,
      googleSearchEngineId,
      providers: {
        google: providers.google,
        github: providers.github,
        ai: providers.ai,
        news: providers.news,
        postman: providers.postman,
        youtubeData: providers.youtubeData,
        youtubeDownloadReady: providers.youtubeDownloadReady,
        browserEngine: browserEngine.available,
      },
      browserEngine: { available: browserEngine.available },
    });
  }

  if (path === "browser/status" && method === "GET") {
    return sendJson(res, { ...(await getBrowserEngineStatus()), workerQueue: getInspectionQueueStatus() });
  }

  // Public latest GitHub commit metadata for top navbar badge
  if (path === "meta/latest-commit" && method === "GET") {
    try {
      const repoParam = reqUrl.searchParams.get("repo") || "";
      const refParam = reqUrl.searchParams.get("ref") || "";
      const commit = await getLatestCommit(repoParam, null, refParam);
      return sendJson(res, commit, 200, { "Cache-Control": "public, max-age=60" });
    } catch (e) {
      return fail(e.message || "Invalid repository.", 400);
    }
  }

  // Lightweight Authorized Monitoring SDK
  if (path === "sdk/wingos-sdk.js" && method === "GET") {
    const fresh = req.headers["if-none-match"] === sdkTag;
    res.writeHead(fresh ? 304 : 200, {
      "ETag": sdkTag,
      "Cache-Control": "public, max-age=300",
      "Content-Type": "application/javascript; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(fresh ? undefined : sdkSource);
    return;
  }

  // Publicly reachable SDK ingest endpoints authenticated strictly by per-project X-WingOS-Key
  if ((path === "ingest/heartbeat" || path === "ingest/telemetry") && (method === "POST" || method === "OPTIONS")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,X-WingOS-Key");
    if (method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (!ready) return fail("Service unavailable.", 503);
    const projectKey = String(req.headers["x-wingos-key"] || "").trim();
    if (!projectKey || projectKey.length < 16) return fail("Missing or invalid X-WingOS-Key.", 401);
    try {
      const db = await database();
      const conn = await db.connections.verifyToken(projectKey);
      if (!conn) return fail("Invalid or revoked project telemetry key.", 401);
      if (!(await db.allow("ingest", conn.projectId, 120))) return many();
      const payload = await readJsonBody(req, 16384);
      if (path === "ingest/heartbeat") {
        await db.connections.recordHeartbeat(conn.tokenHash, {
          sdkVersion: scrub(payload?.sdkVersion || WINGOS_SDK_VERSION),
          env: scrub(payload?.env || "production"),
        });
        return sendJson(res, { ok: true, status: "Connected", receivedAt: Date.now() });
      }
      const ev = {
        kind: scrub(payload?.kind || "log").slice(0, 24),
        route: scrub(payload?.route || "").slice(0, 240),
        status: typeof payload?.status === "number" ? Math.round(payload.status) : null,
        ms: typeof payload?.ms === "number" && payload.ms >= 0 ? Math.round(payload.ms) : null,
        message: scrub(payload?.message || "").slice(0, 400),
        sdkVersion: scrub(payload?.sdkVersion || WINGOS_SDK_VERSION),
        env: scrub(payload?.env || "production"),
        appVersion: scrub(payload?.appVersion || "1.0.0"),
      };
      await db.connections.recordEvent(conn.tokenHash, ev);
      return sendJson(res, { ok: true, receivedAt: Date.now() });
    } catch {
      return fail("Could not record telemetry.", 400);
    }
  }

  if (path === "session" && method === "GET" && !ready) {
    return sendJson(res, { active: false, user: null });
  }

  if (!ready) {
    return fail(
      "Account service is not configured. Contact the site administrator.",
      503,
    );
  }

  // Strict origin check on mutating requests
  if (method !== "GET" && !isAllowedOrigin(req.headers.origin)) {
    return fail("Origin not allowed.", 403);
  }

  try {
    const db = await database();
    const { auth, allow } = db;
    const webHeaders = toWebHeaders(req.headers);
    const ip = clientIP({ headers: webHeaders });
    if (!(await allow("all", ip, 300))) return many();

    if (path.startsWith("auth/") && !(await allow("auth", ip, 45))) return many();
    if (path === "auth/sign-in/social" && !(await allow("login", ip, 12))) return many();
    let body;
    if (method === "POST" || method === "PATCH") {
      const limit = path.endsWith("/reports") ? 524288 : 65536;
      try {
        body = await readJsonBody(req, limit);
      } catch (e) {
        return fail(e.message || "Send valid JSON.", 400);
      }
    }

    // Better Auth endpoints
    if (path.startsWith("auth/")) {
      const allowedRoutes =
        method === "GET"
          ? ["auth/callback/google", "auth/callback/github", "auth/error", "auth/ok"]
          : method === "POST"
            ? ["auth/sign-in/social", "auth/sign-out", "auth/link-social"]
            : [];
      if (!allowedRoutes.includes(path)) return fail("Unknown auth endpoint.", 404);

      if (method === "POST" && path === "auth/sign-in/social") {

        const parsed = z
          .object({ provider: z.enum(["google", "github"]), next: z.string().max(512).optional() }).strict()
          .safeParse(body);
        if (!parsed.success) return fail("Choose Google or GitHub sign-in.", 400);
        if (!providers[parsed.data.provider]) {
          return fail(
            `${parsed.data.provider} sign-in is currently unavailable.`,
            503,
          );
        }
        const requested = safeNextPath(parsed.data.next, "/workspace");
        const nextPath = /^\/(workspace|tools|browser|youtube)(?:\?[^#]*)?$/.test(requested) ? requested : "/workspace";
        const activeOrigin = origin;
        body = {
          provider: parsed.data.provider,
          disableRedirect: true,
          callbackURL: activeOrigin + nextPath,
          errorCallbackURL: activeOrigin + "/login",
        };
      }

      if (path==="auth/sign-out" && !z.object({}).strict().safeParse(body).success) return fail("Unexpected input.");
      if (path === "auth/link-social") {
        const current = await auth.api.getSession({headers:webHeaders});
        if (!current) return fail("Sign in first.",401);
        if (!(await allow("link",current.user.id,5))) return many();
        const link=z.object({privateAccess:z.boolean().optional()}).strict().safeParse(body);
        if(!link.success) return fail("Invalid connection options.");
        body = {provider:"github", scopes:link.data.privateAccess?["repo"]:[], callbackURL:origin+"/workspace?import=github",
          errorCallbackURL:origin+"/workspace?connection=failed", disableRedirect:true};
      }
      const authHeaders = new Headers({ "x-wingos-ip": ip });
      for (const k of ["cookie", "user-agent", "origin", "sec-fetch-site", "content-type"]) {
        if (webHeaders.has(k)) authHeaders.set(k, webHeaders.get(k));
      }
      const result = await auth.handler(
        new Request(origin + "/api/" + path + reqUrl.search, {
          method,
          headers: authHeaders,
          body: method === "POST" ? JSON.stringify(body) : undefined,
        }),
      );
      result.headers.set("Cache-Control", "no-store");
      return pipeWebResponse(res, result);
    }

    // Authenticated session check
    const session = await auth.api.getSession({ headers: webHeaders });
    if (path === "session" && method === "GET") {
      return sendJson(res, { active: Boolean(session), user: sanitizeUser(session?.user) });
    }
    if (!session) return fail("Sign in to continue.", 401);
    const owner = session.user.id;

    const reportMatch = path.match(/^audit\/report\/([a-f0-9-]{36})$/);
    if (reportMatch && method === "GET") {
      if (!(await allow("lighthouse-report", owner, 12))) return many();
      const html = readReport(owner, reportMatch[1]);
      if (!html) {
        res.writeHead(404, {"Content-Type":"text/plain", "Cache-Control":"no-store"});
        return res.end("Report expired or unavailable. Select Run fresh to generate another report.");
      }
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      });
      return res.end(html);
    }

    // Authenticated profile details, connected OAuth accounts, and real workspace statistics
    if (path === "profile" && method === "GET") {
      let connectedAccounts = [];
      try {
        const rows = await auth.api.listUserAccounts({ headers: webHeaders });
        connectedAccounts = (rows || []).map((a) => ({
          id: a.id,
          provider: a.providerId,
          createdAt: a.createdAt || null,
        }));
      } catch {}
      const [userProjects, userHistory, userTests] = await Promise.all([
        db.projects.list(owner).catch(() => []),
        db.history(owner).catch(() => []),
        db.traffic.listTests(owner, null).catch(() => []),
      ]);
      return sendJson(res, {
        user: sanitizeUser(session.user),
        projects:userProjects.slice(0,6).map(({id,name,url,repo,updated})=>({id,name,url,repo,updated})),
        connectedAccounts,
        stats: {
          projects: userProjects.length,
          reports: userHistory.length,
          trafficTests: userTests.length,
          verifiedTargets: (await db.traffic.listVerifiedTargets(owner, null).catch(() => [])).filter((v) => v.verified).length,
          productionProjects: userProjects.filter((p) => p.envType === "production").length,
          linkedRepos: userProjects.filter((p) => Boolean(p.repo)).length,
        },
        recentActivity: userHistory.slice(0, 6).map((r) => ({
          id: r.id,
          label: r.label,
          projectId: r.projectId,
          created: r.created,
          failed: Number(r.summary?.failed) || 0,
        })),
        dbMode,
        providers: {
          google: providers.google,
          github: providers.github,
          ai: providers.ai,
        },
      });
    }

    if (path === "ai/models" && method === "GET") {
      const modes = Object.entries(modelModes()).map(([id,{model}])=>({id,model}));
      return sendJson(res,{configured:Boolean(providers.ai),modes});
    }

    // Wing AI Shared Repair Assistant (runs internal planning and returns ONLY actionable executor output)
    if (path === "ai/repair" && method === "POST") {
      if (!providers.ai) {
        return fail("Wing AI is not configured on the server.", 503);
      }
      if (!(await allow("ai-repair", owner, 20))) return many();
      try {
        const category = scrub(body?.category || "General").slice(0, 40);
        const promptText = String(body?.prompt || "").slice(0, 3000);
        const evidence = String(body?.evidence || "").slice(0, 2000);
        const targetRef = scrub(body?.target || "").slice(0, 300);
        const isShortQa = body?.mode === "short-qa";
        const isPromptEngineer = body?.mode === "generate-prompt";
        const speedMode = ["fast", "balanced", "deep"].includes(body?.speedMode)
          ? body.speedMode
          : isShortQa
            ? "fast"
            : isPromptEngineer
              ? "deep"
              : "balanced";
        const modeConfigMap = modelModes();
        const chosenCfg = modeConfigMap[speedMode];
        const sourceContext = body?.mode === "project-chat" ? [] : Array.isArray(body?.sourceContext) ? body.sourceContext.slice(0, 10) : [];
        if (body?.mode !== "project-chat" && body?.activeFile?.path && body?.activeFile?.content) {
          sourceContext.unshift({
            type: "open-file",
            path: String(body.activeFile.path).slice(0, 240),
            snippet: String(body.activeFile.content).slice(0, 6000),
          });
        }
        if (body?.mode !== "project-chat" && body?.repoContext) {
          sourceContext.push({
            type: "repo-summary",
            summary: JSON.stringify(body.repoContext).slice(0, 4500),
          });
        }
        const cacheKey = createHash("sha256").update(JSON.stringify([owner, body, speedMode])).digest("hex");
        const cached = repairCache.get(cacheKey);
        if (cached && Date.now() - cached.generatedAt < 300000) return sendJson(res, { ...cached, cached: true });
        const knowledge = boundedKnowledge(body?.projectKnowledge);
        let sourceReads = [];
        let latestCommit = null;
        if (knowledge) sourceContext.unshift({ type: "current-project-evidence", summary: knowledge });

        // Metadata and excerpts must describe the same branch snapshot.
        if (/^[a-f0-9-]{36}$/.test(String(body?.projectId || ""))) {
          const owned = await db.projects.get(owner, body.projectId).catch(() => null);
          if (owned?.repo) {
            const token = await githubToken();
            const revision = /^[a-f0-9]{40}$/i.test(String(body.repoRevision || "")) ? body.repoRevision : "";
            latestCommit = await getLatestCommit(owned.repo, token, revision).catch(() => null);
            if (latestCommit?.sha) {
              sourceContext.unshift({
                type: "latest-commit",
                repo: latestCommit.repo,
                shortSha: latestCommit.shortSha,
                message: latestCommit.message,
                author: latestCommit.author,
                date: latestCommit.date,
              });
            }
            if (body?.includeSource === true && revision) {
              const candidates = chooseSourceCandidates(body.projectKnowledge, body.selectedSource, promptText);
              const files = await Promise.allSettled(candidates.map(async candidate => {
                const file = await fetchGitHubFileContent(owned.repo, candidate.file, revision, token);
                return sourceExcerpt(file, candidate.line);
              }));
              sourceReads = files.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : []);
              sourceContext.splice(0, 0, ...sourceReads.map(file => ({type:"verified-repository-excerpt", ...file})));
            }
          }
        }

        const reqT0 = performance.now();
        const workspaceReview = body?.mode === "workspace-review" || body?.mode === "project-chat";
        const runPlanner = speedMode === "deep" && !isShortQa && !isPromptEngineer;
        const internalPlan = !runPlanner
          ? workspaceReview
            ? { plan: "1) Check latest commit & verified code first. 2) Review active page evidence. 3) Cross-check other pages (HTTP/SEO/Security/DevTools/Monitoring).", model: "", durationMs: 0 }
            : category === "API"
              ? { plan: "Use the supplied HTTP measurements and check results.", model: "", durationMs: 0 }
              : isShortQa
                ? { plan: "Answer concisely in 3-6 short lines using only the provided repository summary and open file code. Reply in the same language as the question.", model: "", durationMs: 0 }
                : isPromptEngineer
                  ? { plan: "Architect a detailed, grounded, ready-to-paste coding prompt from latest commit + code + all page evidence.", model: "", durationMs: 0 }
                  : { plan: "Fast direct review using supplied evidence only.", model: "", durationMs: 0 }
          : await askAiPlanner({
              project: body?.project || { name: "WingOS Project" },
              telemetrySummary: { category, targetRef, evidence, question:promptText.slice(0,600), revision:knowledge?.revision, issues:knowledge?.findings?.slice(0,3), network:knowledge?.network?.count, timings:{median:knowledge?.network?.medianMs,p95:knowledge?.network?.p95Ms}, staticCalls:knowledge?.source?.staticCallExamples?.slice(0,3), verifiedFiles: sourceReads.map(f=>f.path), report: knowledge?.audit?.focus, latestCommit: latestCommit?.shortSha || "" },
              findings: [],
              missingInfo: [],
              modelOverride: modeConfigMap.deep.model,
            }).catch(() => ({ plan: "", model: "", durationMs: 0 }));

        const exec = await askAiExecutor({
          workspaceReview,
          apiReview: category === "API",
          promptEngineer: isPromptEngineer,
          project: body?.project || { name: "WingOS Project" },
          plan: reviewGuide(category)+"\n"+(internalPlan.plan || ""),
          sourceContext,
          modelOverride: chosenCfg.model,
          maxTokensOverride: isPromptEngineer ? Math.max(chosenCfg.maxTokens, 1400) : chosenCfg.maxTokens,
          findings: isShortQa
            ? []
            : [
                {
                  title: body?.title || `${category} issue`,
                  severity: body?.severity || "medium",
                  evidence,
                  suggestedFix: "Provide minimal concrete edits and explicit acceptance tests.",
                },
              ],
          question: promptText || `Fix this ${category} issue at ${targetRef}. Return concrete changes and acceptance tests.`,
        });
        const totalDurationMs = Math.round(performance.now() - reqT0);

        const trace = [];
        if (latestCommit?.shortSha) {
          trace.push({
            id: "commit",
            type: "tool",
            toolName: "glob",
            primary: "Commit",
            secondary: `${latestCommit.shortSha} · ${String(latestCommit.message || "").slice(0, 60)}`,
            details: [
              { text: `Repo: ${latestCommit.repo}`, tone: "ctx" },
              { text: `Author: ${latestCommit.author || "unknown"} · ${latestCommit.date || ""}`, tone: "muted" },
            ],
          });
        }
        if (internalPlan.plan && runPlanner) {
          trace.push({
            id: "plan",
            type: "reasoning",
            sentences: internalPlan.plan.split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, 6),
            durationSeconds: Math.max(0.2, Math.round((internalPlan.durationMs || 400) / 100) / 10),
          });
        }
        trace.push({
          id: "ctx",
          type: "tool",
          toolName: sourceReads.length || body?.activeFile?.path ? "read_file" : "search",
          primary: sourceReads.length || body?.activeFile?.path ? "Read" : "Inspect",
          args: sourceReads.length
            ? { path: sourceReads[0].path }
            : body?.activeFile?.path
              ? { path: String(body.activeFile.path).slice(0, 120) }
              : { pattern: `${category} evidence` },
          secondary: targetRef || `${category} telemetry`,
          details: [
            { text: `Category: ${category} · Mode: ${speedMode} (max ${exec.maxTokensUsed || chosenCfg.maxTokens} tok)`, tone: "ctx" },
            { text: `Evidence: ${evidence.length} chars · ${sourceReads.length} code excerpt(s)${knowledge ? " · cross-page snapshot" : ""}`, tone: "muted" },
          ],
        });
        trace.push({
          id: "exec",
          type: "tool",
          toolName: "agent",
          primary: isPromptEngineer ? "Prompt" : "Generate",
          secondary: `${exec.model}${exec.fallbackUsed ? " (fallback)" : ""} · ${exec.durationMs || totalDurationMs}ms`,
          status: "completed",
        });

        const answer = {
          category,
          mode: isPromptEngineer ? "generate-prompt" : body?.mode || "repair",
          output: exec.answer,
          model: exec.model,
          knowledgeRevision: knowledge?.revision || null,
          latestCommit: latestCommit?.shortSha ? { shortSha: latestCommit.shortSha, message: latestCommit.message, repo: latestCommit.repo } : null,
          sourceReads: sourceReads.map(({path,ref,startLine,endLine}) => ({path,ref,startLine,endLine})),
          plannerModel: internalPlan.model || "",
          speedMode,
          maxTokensUsed: exec.maxTokensUsed || chosenCfg.maxTokens,
          durationMs: totalDurationMs,
          plannerDurationMs: internalPlan.durationMs || 0,
          executorDurationMs: exec.durationMs || totalDurationMs,
          fallbackUsed: Boolean(exec.fallbackUsed || internalPlan.fallbackUsed),
          trace,
          generatedAt: Date.now(),
        };
        if (repairCache.size >= 64) repairCache.delete(repairCache.keys().next().value);
        repairCache.set(cacheKey, answer);
        return sendJson(res, answer);
      } catch (e) {
        return fail(e.message || "Wing AI request failed.", 502);
      }
    }

    // Private Admin API Health Center (strict server-side ADMIN_EMAILS allowlist)
    if (path === "admin/api-health" && method === "GET") {
      if (!isAdminUser(session.user)) return fail("Administrator access required.", 403);
      return sendJson(res, {
        providers: getApiHealthInventory(),
        dbMode,
        checkedAt: Date.now(),
      });
    }
    const adminCheckMatch = path.match(/^admin\/api-health\/([a-z0-9-]+)\/check$/);
    if (adminCheckMatch && method === "POST") {
      if (!isAdminUser(session.user)) return fail("Administrator access required.", 403);
      if (!(await allow("admin-check", owner, 30))) return many();
      try {
        const result = await runProviderHealthCheck(adminCheckMatch[1], {
          getBrowserStatus: getBrowserEngineStatus,
          dbMode,
          testRedis: testRedisReachable,
        });
        return sendJson(res, { result, providers: getApiHealthInventory() });
      } catch (e) {
        return fail(e.message || "Provider health check failed.", 400);
      }
    }

    // Real-time Execution Lifecycle SSE Endpoints
    const jobEventsMatch = path.match(/^jobs\/([a-f0-9-]{36})\/events$/);
    if (jobEventsMatch && method === "GET") {
      const ok = subscribeJob(owner, jobEventsMatch[1], res);
      if (!ok) return fail("Job not found.", 404);
      return;
    }
    const jobGetMatch = path.match(/^jobs\/([a-f0-9-]{36})$/);
    if (jobGetMatch && method === "GET") {
      const job = getJob(owner, jobGetMatch[1]);
      return job ? sendJson(res, { job }) : fail("Job not found.", 404);
    }

    if (path.startsWith("traffic/") || path === "inspect/load-test") return fail("Coming soon", 404);

    if (method === "GET" && path === "history") return sendJson(res,{reports:await db.history(owner)});
    if (method === "GET" && path === "agents") {
      if (!(await allow("health", owner, 15))) return many();
      const force = reqUrl.searchParams.get("force") === "1";
      return sendJson(res, await agentHealth(force));
    }
    async function githubToken() {
      try {
        const accounts = await auth.api.listUserAccounts({headers:webHeaders});
        const linked = accounts.find(a => a.providerId === "github");
        if (!linked) return null;
        const result = await auth.api.getAccessToken({headers:webHeaders,body:{accountId:linked.id}});
        return result?.accessToken;
      } catch { return null; }
    }
    if (method === "GET" && path === "github/latest-commit") {
      if (!(await allow("repos", owner, 30))) return many();
      try {
        const repoParam = reqUrl.searchParams.get("repo") || "";
        const refParam = reqUrl.searchParams.get("ref") || "";
        const token = await githubToken();
        const commit = await getLatestCommit(repoParam, token, refParam);
        return sendJson(res, commit, 200, { "Cache-Control": "private, max-age=60" });
      } catch (e) {
        return fail(e.message || "Could not fetch latest commit.", 400);
      }
    }
    if (method === "GET" && path === "github/repos") {
      if (!(await allow("repos",owner,20))) return many();
      const token = await githubToken();
      if (!token) return sendJson(res,{connected:false});
      const fetchAll = reqUrl.searchParams.get("all") === "1";
      const page = z.coerce.number().int().min(1).max(100).safeParse(reqUrl.searchParams.get("page") || 1);
      if (!page.success) return fail("Invalid page.");
      const maxPages = fetchAll ? 5 : 1;
      const seen = new Set();
      const collected = [];
      let privateAccess = false;
      let hasMore = false;
      for (let p = page.data; p < page.data + maxPages; p++) {
        const response = await fetch("https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=100&page="+p,{
          headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","User-Agent":"WingOS"},
          redirect:"error",signal:AbortSignal.timeout(10000)
        });
        if (response.status===401) return sendJson(res,{connected:false});
        if (!response.ok) {
          if (collected.length) break;
          return fail("GitHub could not list repositories. Try a public URL or folder.",502);
        }
        const rows=await response.json();
        if (response.headers.get("x-oauth-scopes")?.split(",").some(x=>x.trim()==="repo") || rows.some(r=>r.private)) {
          privateAccess = true;
        }
        for (const r of rows) {
          if (!r?.full_name || seen.has(r.full_name)) continue;
          seen.add(r.full_name);
          collected.push({
            name:r.full_name,
            shortName:r.name,
            owner:r.owner?.login || "",
            description:r.description ? String(r.description).slice(0,140) : "",
            private:!!r.private,
            language:r.language || "",
            branch:r.default_branch || "main",
            stars:Number(r.stargazers_count)||0,
            updatedAt:r.pushed_at || r.updated_at || null,
            url:r.html_url || "",
          });
        }
        hasMore = rows.length === 100;
        if (!hasMore) break;
      }
      return sendJson(res,{connected:true,privateAccess,more:hasMore,repos:collected});
    }
    // Projects CRUD
    if (path === "projects" && method === "GET") {
      const projects = await db.projects.list(owner);
      const dur = Math.round((performance.now() - reqStart) * 100) / 100;
      return sendJson(
        res,
        {
          projects,
          user: sanitizeUser(session.user),
          providers: { ai: providers.ai, news: providers.news, postman: providers.postman },
        },
        200,
        { "Server-Timing": `projects;dur=${dur}` },
      );
    }
    if (path === "search" && method === "GET") {
      const q = reqUrl.searchParams.get("q") || "";
      const envType = reqUrl.searchParams.get("env") || "all";
      const limit = Number(reqUrl.searchParams.get("limit") || 25);
      const result = await db.search(owner, { q, envType, limit });
      const timingMs = Math.round((performance.now() - reqStart) * 100) / 100;
      return sendJson(
        res,
        {
          projects: result.projects,
          reports: result.reports,
          usesIndex: result.usesIndex,
          timingMs,
        },
        200,
        { "Server-Timing": `search;dur=${timingMs}` },
      );
    }
    if (path === "projects" && method === "POST") {
      if (!(await allow("create", owner, 30))) return many();
      const parsed = projectSchema.safeParse(body);
      if (!parsed.success || parsed.data.authorized !== true) {
        return fail("Name your project and confirm authorization.", 400);
      }
      let normalizedUrl;
      try {
        if (parsed.data.repo) parsed.data.repo = repoSlug(parsed.data.repo);
        normalizedUrl = parsed.data.url ? target(parsed.data.url) : "";
        if (normalizedUrl && new URL(normalizedUrl).origin === getRequestOrigin(req)) throw Error("Same origin");
      } catch (e) {
        return fail(
          e.message === "Same origin"
            ? "Use a separate app or port from WingOS itself."
            : e.message || "Enter a valid HTTPS or localhost URL.",
          400,
        );
      }
      const created = await db.projects.create(owner, {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        url: normalizedUrl,
        repo: parsed.data.repo,
        envType: parsed.data.envType,
        description: parsed.data.description,
      });
      return created
        ? sendJson(res, created, 201)
        : fail("Project limit reached (100).", 409);
    }

    const projectMatch = path.match(/^projects\/([a-f0-9-]{36})$/);
    if (projectMatch && method === "PATCH") {
      const parsed = projectSchema.safeParse(body);
      if (!parsed.success) return fail("Invalid project details.", 400);
      let normalizedUrl;
      try {
        if (parsed.data.repo) parsed.data.repo = repoSlug(parsed.data.repo);
        normalizedUrl = parsed.data.url ? target(parsed.data.url) : "";
        if (normalizedUrl && new URL(normalizedUrl).origin === getRequestOrigin(req)) throw Error("Same origin");
      } catch (e) {
        return fail(e.message || "Enter a valid HTTPS or localhost URL.", 400);
      }
      const updated = await db.projects.update(owner, projectMatch[1], {
        name: parsed.data.name,
        url: normalizedUrl,
        repo: parsed.data.repo,
        envType: parsed.data.envType,
        description: parsed.data.description,
      });
      return updated ? sendJson(res, updated) : fail("Project not found.", 404);
    }
    if (projectMatch && method === "DELETE") {
      const removed = await db.projects.remove(owner, projectMatch[1]);
      return removed ? sendJson(res, { ok: true }) : fail("Project not found.", 404);
    }

    // Saved Reports
    const reportsMatch = path.match(/^projects\/([a-f0-9-]{36})\/reports$/);
    if (reportsMatch && method === "GET") {
      const project = await db.projects.get(owner, reportsMatch[1]);
      if (!project) return fail("Project not found.", 404);
      return sendJson(res, { reports: await db.reports.list(owner, project.id) });
    }
    if (reportsMatch && method === "POST") {
      const project = await db.projects.get(owner, reportsMatch[1]);
      if (!project) return fail("Project not found.", 404);
      if (!(await allow("save",owner,30))) return many();
      if (!aiSchema.shape.summary.safeParse(body?.summary).success ||
          !z.object({
            network: z.array(z.object({method:z.string(),path:z.string(),status:z.number(),ms:z.number().nullable().optional(),source:z.string().max(40).optional()})).max(150),
            events: z.array(z.object({kind:z.string(),message:z.string()})).max(80),
            security: z.object({
              version: z.number().int().max(10).optional(),
              commitSha: z.string().max(64).nullable().optional(),
              analyzedAt: z.number().nullable().optional(),
              sourceMode: z.string().max(30).optional(),
              summary: z.record(z.string(), z.any()).optional(),
              checks: z.array(z.object({
                id: z.string().max(80),
                category: z.string().max(40),
                title: z.string().max(140),
                status: z.string().max(24),
              })).max(80).optional(),
            }).optional(),
          }).safeParse(body?.payload).success) return fail("Invalid report.");
      const label = String(body?.label || "Snapshot " + new Date().toLocaleString()).slice(0, 120);
      const created = await db.reports.create(owner, project.id, {
        id: crypto.randomUUID(),
        label,
        summary: body?.summary || {},
        payload: body?.payload || {},
      });
      return created ? sendJson(res, created, 201) : fail("Report limit reached (50).", 409);
    }
    const deleteReportMatch = path.match(/^projects\/([a-f0-9-]{36})\/reports\/([a-f0-9-]{36})$/);
    if (deleteReportMatch && method === "DELETE") {
      const ok = await db.reports.remove(owner, deleteReportMatch[1], deleteReportMatch[2]);
      return ok ? sendJson(res, { ok: true }) : fail("Report not found.", 404);
    }

    // API Request Runner Proxy
    if (path === "proxy-request" && method === "POST") {
      if (!(await allow("proxy", owner, 40))) return many();
      const valid = z.object({url:z.string().max(2048),method:z.enum(["GET","POST","HEAD","OPTIONS","PUT","PATCH","DELETE"]),
        headers:z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),z.string().max(4096).regex(/^[^\r\n]*$/)).optional(),
        body:z.string().max(60000).optional(),
        followRedirects:z.boolean().optional()}).strict().safeParse(body);
      if (!valid.success) return fail("Check method, URL, headers and body.");
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once("close", cancel);
      try {
        const result = await withSlot(owner, () => executeServerApiRequest(
          { ...valid.data, url: apiTarget(valid.data.url) },
          { local, signal: controller.signal },
        ));
        if (!res.destroyed) return sendJson(res, result);
      } catch (e) {
        if (e.status === 429) res.setHeader("Retry-After", "2");
        if (!res.destroyed) return fail(e.message || "Proxy request failed.", e.status || 400);
      } finally {
        res.off("close", cancel);
      }
      return;
    }

    // Built-in HTML SEO & Security Headers Audit
    if (path === "analyze/url" && method === "POST") {
      if (!(await allow("analyze", owner, 30))) return many();
      try {
        return sendJson(res, await analyzeUrlServer(target(body?.url)));
      } catch (e) {
        return fail(e.message || "URL analysis failed.", 400);
      }
    }

    // Multi-page SEO Content, Headings, Fonts & Images Audit
    if (path === "seo/content-audit" && method === "POST") {
      if (!(await allow("seo-content", owner, 12))) return many();
      try {
        return sendJson(res, await analyzeSiteContent(target(body?.url), { single: body?.single === true }));
      } catch (e) {
        return fail(e.message || "SEO content audit failed.", 400);
      }
    }

    // RapidAPI Hub - Postman
    if (path === "postman/rapid" && method === "POST") {
      if (!providers.postman) return fail("RAPIDAPI_KEY is not configured.", 503);
      if (!(await allow("postman", owner, 25))) return many();
      try {
        return sendJson(
          res,
          await callRapidApiPostman({ path: body?.path, method: body?.method, body: body?.body }),
        );
      } catch (e) {
        return fail(e.message || "RapidAPI Postman request failed.", 502);
      }
    }

    // Real-Time World & Tech News (RapidAPI)
    if (path === "news" && method === "GET") {
      if (!providers.news) return fail("RAPIDAPI_KEY is not configured.", 503);
      if (!(await allow("news", owner, 20))) return many();
      try {
        return sendJson(
          res,
          await fetchRealtimeNews({
            query: reqUrl.searchParams.get("q") || "",
            limit: Number(reqUrl.searchParams.get("limit") || 10),
          }),
        );
      } catch (e) {
        return fail(e.message || "News API failed.", 502);
      }
    }

    // Public GitHub repository route analysis
    if (path === "github/repo" && method === "POST") {
      if (!(await allow("github", owner, 15))) return many();
      try {
        return sendJson(res, await fetchGitHubRepoRoutes(body?.repo, await githubToken(), body?.ref));
      } catch (e) {
        return fail(e.message || "Could not analyze GitHub repository.", 400);
      }
    }
    if (path === "github/branches" && method === "GET") {
      if (!(await allow("github-meta", owner, 25))) return many();
      try {
        return sendJson(res, await fetchGitHubBranches(reqUrl.searchParams.get("repo") || "", await githubToken()));
      } catch (e) {
        return fail(e.message || "Could not list repository branches.", 400);
      }
    }
    if (path === "github/revision" && method === "POST") {
      if (!(await allow("github-meta", owner, 25))) return many();
      try { return sendJson(res, await fetchGitHubRevision(body?.repo, body?.ref || "HEAD", await githubToken())); }
      catch (e) { return fail(e.message || "Could not check repository revision.", 400); }
    }
    if (path === "github/tree" && method === "POST") {
      if (!(await allow("github-meta", owner, 25))) return many();
      try {
        return sendJson(res, await fetchGitHubTreeAll(body?.repo, body?.ref || "HEAD", await githubToken()));
      } catch (e) {
        return fail(e.message || "Could not fetch repository file tree.", 400);
      }
    }
    if (path === "github/file" && method === "POST") {
      if (!(await allow("github-file", owner, 60))) return many();
      try {
        return sendJson(res, await fetchGitHubFileContent(body?.repo, body?.path, body?.ref || "HEAD", await githubToken()));
      } catch (e) {
        return fail(e.message || "Could not read file content.", 400);
      }
    }

    // Self-hosted Lighthouse Performance Audit (single primary action — no PageSpeed API!)
    if (path === "audit/performance" && method === "POST") {

      let safeHref;
      try {
        safeHref = target(body?.url);
      } catch (e) {
        return fail(e.message || "Enter a valid URL.", 400);
      }
      const force = Boolean(body?.force);
      const formFactor = body?.formFactor === "mobile" ? "mobile" : "desktop";
      const key = JSON.stringify([path, safeHref, body.projectId, body.formFactor, body.includeDeep, body.includeLighthouse, body.repoAtRun]);
      if (body.background === true && inspectionBusy(owner)) {
        const match = [...inspectionJobs].find(([, j]) => j.owner === owner && j.state === "running" && j.key === key);
        if (match) return sendJson(res, { id: match[0], state: "running" }, 202);
        return fail("Another inspection is running. Wait for it to finish before changing tests.", 409);
      }
      if (!(await allow("lh-audit", owner, 8))) return many();
      const job = createJob(owner, "performance-audit", { key, url: safeHref, formFactor });
      return respondToAudit(res, job, body?.background === true, async () => {
        const result = await runLighthouseAudit(safeHref, {
          owner,
          force,
          formFactor,
          onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
          onStage: (st) => updateJobStage(job.id, st, "RUNNING"),
        });
        finishJob(job.id, result.runtimeError ? "PARTIALLY COMPLETED" : "COMPLETED", result.runtimeError?.message || null);
        return { jobId: job.id, audit: result };
      });
    }

    // Combined Full Website Audit (SEO & Accessibility button — reuses compatible Lighthouse!)
    if (path === "audit/full" && method === "POST") {

      let safeHref;
      try {
        safeHref = target(body?.url);
      } catch (e) {
        return fail(e.message || "Enter a valid URL.", 400);
      }
      const key = JSON.stringify([path, safeHref, body.projectId, body.formFactor, body.includeDeep, body.includeLighthouse, body.repoAtRun]);
      if (body.background === true && inspectionBusy(owner)) {
        const match = [...inspectionJobs].find(([, j]) => j.owner === owner && j.state === "running" && j.key === key);
        if (match) return sendJson(res, { id: match[0], state: "running" }, 202);
        return fail("Another inspection is running. Wait for it to finish before changing tests.", 409);
      }
      if (!(await allow("full-audit", owner, 6))) return many();
      const job = createJob(owner, "full-website-audit", { key, url: safeHref });
      return respondToAudit(res, job, body?.background === true, async checkpoint => {
        const result = await runFullWebsiteAudit(safeHref, {
          checkpoint,
          owner,
          force: Boolean(body?.force),
          formFactor: body?.formFactor === "mobile" ? "mobile" : "desktop",
          includeDeep: body?.includeDeep === true,
          includeLighthouse: body?.includeLighthouse === true,
          onStage: (st) => updateJobStage(job.id, st, "RUNNING"),
        });
        if (body?.projectId && /^[a-f0-9-]{36}$/.test(String(body.projectId))) {
          const owned = await db.projects.get(owner, body.projectId).catch(() => null);
          if (owned) {
            await db.monitors.record(owner, owned.id, {
              available: (result.page?.status || result.deep?.status || 0) >= 200 && (result.page?.status || result.deep?.status || 0) < 400,
              httpStatus: result.page?.status || result.deep?.status || 0,
              ttfbMs: result.deep?.performance?.ttfbMs ?? result.page?.ttfbMs ?? null,
              lcpMs: result.lighthouse?.metrics?.lcpMs ?? result.deep?.performance?.lcpMs ?? null,
              cls: result.lighthouse?.metrics?.cls ?? result.deep?.performance?.cls ?? null,
              seoScore: result.lighthouse?.scores?.seo ?? result.seo?.score ?? null,
              errorCount: result.deep?.console ? result.deep.console.filter((c) => c.level === "error" || c.kind === "error" || c.kind === "exception").length : null,
              source: result.mode === "http" ? "http-audit" : "full-audit",
            }).catch(() => {});
          }
        }
        finishJob(job.id, result.status, result.errors?.length ? `${result.errors.length} sub-audit error(s)` : null);
        return { jobId: job.id, ...result };
      });
    }

    // Real SSL/TLS certificate check (node:tls)
    if (path === "monitors/ssl" && method === "POST") {
      if (!(await allow("ssl-check", owner, 30))) return many();
      try {
        return sendJson(res, { ssl: await inspectSslCertificate(target(body?.url)) });
      } catch (e) {
        return fail(e.message || "SSL inspection failed.", 400);
      }
    }

    // Defensive evidence-based Security Analysis (revision-cached, owner-isolated)
    if (path === "security/libraries" && method === "GET") {
      if (!(await allow("security-libs", owner, 30))) return many();
      return sendJson(res, { libraries: getInstalledAnalyzerInventory() });
    }
    if (path === "security/analyze" && method === "POST") {
      if (!(await allow("security-analyze", owner, 25))) return many();
      if (body?.projectId) {
        const owned = await db.projects.get(owner, body.projectId);
        if (!owned) return fail("Project not found.", 404);
      }
      try {
        return sendJson(res, { ...runSecurityAnalysisForOwner(owner, body), libraries: getInstalledAnalyzerInventory() });
      } catch (e) {
        return fail(e.message || "Security analysis failed.", 400);
      }
    }

    // Owner-scoped asynchronous jobs avoid holding open the Next.js reverse proxy.
    const jobMatch = path.match(/^inspect\/jobs\/([a-f0-9-]{36})$/);
    if (jobMatch && method === "GET") {
      const job = inspectionJobs.get(jobMatch[1]);
      if (!job || job.owner !== owner) {
        let saved = null;
        try {
          saved = await db.auditJobs?.read(jobMatch[1], owner);
        } catch {
          return fail("Saved analysis temporarily unavailable.", 503);
        }
        if (!saved) return fail("No saved result. Start a new analysis.", 404);
        if (saved.state === "partial") return sendJson(res, {state:"done",result:saved.result});
        if (saved.state === "running") return sendJson(res, {state:"failed",error:"Worker restarted before the first measurement. Run analysis again."});
        return sendJson(res, saved);
      }
      if (job.partial && reqUrl.searchParams.get("checkpoint") === "1") {
        return sendJson(res, { state: "partial", result: job.partial });
      }
      return sendJson(res, { state: job.state, stage: getJob(owner, jobMatch[1])?.stage, result: job.result, error: job.error });
    }
    if (path === "inspect/jobs" && method === "POST") {
      const kind = body?.kind;
      if (!["deep", "seo", "lighthouse", "network"].includes(kind)) return fail("Invalid analysis type.", 400);
      if (!(await allow("analysis-job", owner, 12))) return many();
      if (inspectionBusy(owner)) return fail("An analysis is already running or the worker is busy.", 429);
      let url; try { url = target(body?.url); } catch (e) { return fail(e.message, 400); }
      const id = randomUUID(); const job = { owner, created: Date.now(), state: "running" };
      inspectionJobs.set(id, job);
      setTimeout(()=>inspectionJobs.delete(id),600000).unref();
      const options = { scroll: body?.scroll===true, capturePreview: kind === "deep" && body?.capturePreview === true, device: ["desktop","laptop","tablet","mobile"].includes(body?.device) ? body.device : "desktop", throttle: ["none","fast4g","slow4g","offline"].includes(body?.throttle) ? body.throttle : "none", disableCache: body?.disableCache === true };
      Promise.resolve().then(() => kind === "network" ? scanNetwork(url) : kind === "deep" ? runDeepWebsiteInspection(url, options) : kind === "seo" ? runDeepSeoAnalysis(url) : runLighthouseAudit(url, { owner, formFactor: options.device })).then(result => { job.result = result; job.state = "done"; }).catch(e => { job.error = kind === "lighthouse" ? "Lighthouse failed to measure this page." : scrub(String(e.message || "Analysis failed")).slice(0,250); job.state = "failed"; console.error("[analysis]", kind, e.name); });
      return sendJson(res, { id, state: "running" }, 202);
    }

    // Deep Website Inspector (Playwright + CDP + axe-core)
    if (path === "inspect/deep" && method === "POST") {
      if (!(await allow("deep-inspect", owner, 8))) return many();
      try {
        const options = {
          devtools: body?.devtools === true && body?.background === true,
          capturePreview: body?.devtools === true && body?.background === true,
          device: body?.device === "mobile" ? "mobile" : "desktop",
          throttle: ["none", "fast4g", "slow4g", "offline"].includes(body?.throttle) ? body.throttle : "none",
          disableCache: body?.disableCache === true,
        };
        if (options.devtools && body?.background === true) {
          const url = target(body.url);
          if (inspectionBusy(owner)) return fail("Another inspection is running.",409);
          const job = createJob(owner,"devtools",{key:JSON.stringify([path,url,options.device]),url});
          return respondToAudit(res,job,true,async checkpoint=>{
            updateJobStage(job.id,"Sampling public assets","RUNNING");
            const http = await scanNetwork(url).catch(()=>null);
            // Keep the shared API responsive when Chromium cannot fit alongside Next.
            const memory = process.constrainedMemory?.() || 0;
            if (!process.env.BROWSER_WS_ENDPOINT?.trim() && (memory ? memory <= 512*1024**2 : !!process.env.RENDER)) {
              const warning = "HTTP sample only. This worker has limited memory. Connect the preview script for live console and network, or configure a remote browser for snapshots.";
              if (!http) throw Error("Public assets unavailable.");
              finishJob(job.id,"PARTIALLY COMPLETED",warning);
              return {http,warning};
            }
            if (http) await checkpoint({http, warning:"Browser interrupted. Public asset sample recovered."});
            try {
              const capture = await runDeepWebsiteInspection(url,{...options,onStage:stage=>updateJobStage(job.id,stage,"RUNNING")});
              finishJob(job.id,"COMPLETED");
              return {capture};
            } catch (err) {
              if (!http) throw err;
              finishJob(job.id,"PARTIALLY COMPLETED",err.message);
              return {http,warning:err.message};
            }
          });
        }
        const result = await runDeepWebsiteInspection(target(body?.url), options);
        if (body?.projectId && /^[a-f0-9-]{36}$/.test(String(body.projectId))) {
          const owned = await db.projects.get(owner, body.projectId);
          if (owned) {
            await db.monitors.record(owner, owned.id, {
              available: result.status >= 200 && result.status < 400,
              httpStatus: result.status,
              ttfbMs: result.performance?.ttfbMs ?? null,
              lcpMs: result.performance?.lcpMs ?? null,
              cls: result.performance?.cls ?? null,
              seoScore: null,
              errorCount: (result.console || []).filter((c) => c.kind === "error" || c.kind === "exception").length,
              source: "deep-inspector",
            }).catch(() => {});
          }
        }
        return sendJson(res, result);
      } catch (e) {
        return fail(e.message || "Deep website inspection failed.", 502);
      }
    }

    // Deep Technical SEO Inspector (cheerio + robots.txt + sitemap.xml + broken link probe)
    if (path === "inspect/seo" && method === "POST") {
      if (!(await allow("seo-inspect", owner, 15))) return many();
      try {
        const result = await runDeepSeoAnalysis(target(body?.url));
        if (body?.projectId && /^[a-f0-9-]{36}$/.test(String(body.projectId))) {
          const owned = await db.projects.get(owner, body.projectId);
          if (owned) {
            await db.monitors.record(owner, owned.id, {
              available: result.status >= 200 && result.status < 400,
              httpStatus: result.status,
              ttfbMs: null,
              lcpMs: null,
              cls: null,
              seoScore: result.score,
              errorCount: result.issues.filter((i) => i.severity === "critical" || i.severity === "high").length,
              source: "seo-inspector",
            }).catch(() => {});
          }
        }
        return sendJson(res, result);
      } catch (e) {
        return fail(e.message || "SEO analysis failed.", 400);
      }
    }

    // Dedicated AI Planner & AI Executor Endpoints
    if (path === "ai/plan" && method === "POST") {
      if (!providers.ai) return fail("AI Planner is not configured on the server.", 503);
      if (!(await allow("ai-plan", owner, 20))) return many();
      try {
        return sendJson(res, await askAiPlanner(body || {}));
      } catch (e) {
        return fail(e.message || "AI Planner failed.", 502);
      }
    }
    if (path === "ai/execute" && method === "POST") {
      if (!providers.ai) return fail("AI Executor is not configured on the server.", 503);
      if (!(await allow("ai-exec", owner, 20))) return many();
      try {
        return sendJson(res, await askAiExecutor(body || {}));
      } catch (e) {
        return fail(e.message || "AI Executor failed.", 502);
      }
    }

    // Project Connection (Monitoring SDK), Telemetry & Real Historical Monitors
    const connMatch = path.match(/^projects\/([a-f0-9-]{36})\/connection$/);
    if (connMatch && method === "GET") {
      const project = await db.projects.get(owner, connMatch[1]);
      if (!project) return fail("Project not found.", 404);
      const connection = await db.connections.get(owner, project.id);
      return sendJson(res, {
        connection,
        sdkVersion: WINGOS_SDK_VERSION,
        endpointOrigin: getRequestOrigin(req),
      });
    }
    const tokenMatch = path.match(/^projects\/([a-f0-9-]{36})\/connection\/token$/);
    if (tokenMatch && method === "POST") {
      const project = await db.projects.get(owner, tokenMatch[1]);
      if (!project) return fail("Project not found.", 404);
      if (!(await allow("token-rotate", owner, 10))) return many();
      if (body?.temporary && dbMode !== "mongodb") return fail("Temporary keys require MongoDB.");
      const expiresAt = body?.temporary === true ? Date.now()+3600000 : null;
      res.setHeader("Cache-Control","private, no-store");
      const rawToken = `wos_${randomBytes(32).toString("hex")}`;
      const connection = await db.connections.rotateToken(owner, project.id, rawToken, expiresAt);
      return sendJson(res, {
        token: rawToken, // Returned once upon rotation; only HMAC hash is stored in DB.
        connection,
        prompt: buildIntegrationPrompt({
          framework: body?.framework || "nextjs",
          projectName: project.name,
          endpointOrigin: getRequestOrigin(req),
          envType: project.envType,
          hasToken: true,
        }),
      });
    }
    const promptMatch = path.match(/^projects\/([a-f0-9-]{36})\/connection\/prompt$/);
    if (promptMatch && method === "POST") {
      const project = await db.projects.get(owner, promptMatch[1]);
      if (!project) return fail("Project not found.", 404);
      const connection = await db.connections.get(owner, project.id);
      return sendJson(res, {
        prompt: buildIntegrationPrompt({
          framework: body?.framework || "nextjs",
          projectName: project.name,
          endpointOrigin: getRequestOrigin(req),
          envType: project.envType,
          hasToken: connection.configured,
        }),
      });
    }
    const telMatch = path.match(/^projects\/([a-f0-9-]{36})\/telemetry$/);
    if (telMatch && method === "GET") {
      const project = await db.projects.get(owner, telMatch[1]);
      if (!project) return fail("Project not found.", 404);
      return sendJson(res, { events: await db.telemetry.list(owner, project.id, 80) });
    }
    const monMatch = path.match(/^projects\/([a-f0-9-]{36})\/monitors$/);
    if (monMatch && method === "GET") {
      const project = await db.projects.get(owner, monMatch[1]);
      if (!project) return fail("Project not found.", 404);
      return sendJson(res, { samples: await db.monitors.list(owner, project.id, 60) });
    }
    const monCheckMatch = path.match(/^projects\/([a-f0-9-]{36})\/monitors\/check$/);
    if (monCheckMatch && method === "POST") {
      const project = await db.projects.get(owner, monCheckMatch[1]);
      if (!project) return fail("Project not found.", 404);
      if (!project.url) return fail("Add a URL to this project before running an availability check.", 400);
      if (!(await allow("monitor-check", owner, 25))) return many();
      try {
        const resCheck = await analyzeUrlServer(project.url);
        const sample = await db.monitors.record(owner, project.id, {
          available: resCheck.status >= 200 && resCheck.status < 400,
          httpStatus: resCheck.status,
          ttfbMs: resCheck.ttfbMs,
          lcpMs: null,
          cls: null,
          seoScore: null,
          errorCount: resCheck.status >= 400 ? 1 : 0,
          source: "availability-check",
        });
        return sendJson(res, { sample });
      } catch (e) {
        const sample = await db.monitors.record(owner, project.id, {
          available: false,
          httpStatus: 0,
          ttfbMs: null,
          lcpMs: null,
          cls: null,
          seoScore: null,
          errorCount: 1,
          source: "availability-check",
        });
        return sendJson(res, { sample, error: "HTTP check failed. Verify the public URL and certificate." });
      }
    }

    // Groq Dual-Agent AI (Planner -> Writer)
    if (path === "explain" && method === "POST") {
      if (!providers.ai) {
        return fail("Configure GROQ_PLANNER_API_KEY and GROQ_WRITER_API_KEY.", 503);
      }
      if (!(await allow("ai", owner, 15)) || !(await allow("ai-ip", ip, 30))) return many();
      const parsed = aiSchema.safeParse(body);
      if (!parsed.success) return fail("Invalid AI prompt payload.", 400);
      try {
        return sendJson(res, await askGroqDualAgent(parsed.data));
      } catch (e) {
        return fail(e.message || "Groq AI failed.", 502);
      }
    }

    // YouTube Branch APIs
    if (path === "youtube/search" && method === "GET") {
      if (!providers.youtubeData) return fail("YOUTUBE_DATA_API_KEY is not configured.", 503);
      if (!(await allow("yt-search", owner, 30))) return many();
      try {
        return sendJson(res, {
          videos: await searchYouTube(reqUrl.searchParams.get("q") || "", 16),
        });
      } catch (e) {
        return fail(e.message, 502);
      }
    }
    if (path === "youtube/video" && method === "GET") {
      if (!providers.youtubeData) return fail("YOUTUBE_DATA_API_KEY is not configured.", 503);
      try {
        return sendJson(res, {
          video: await getYouTubeVideo(reqUrl.searchParams.get("id") || ""),
        });
      } catch (e) {
        return fail(e.message, 400);
      }
    }
    if (path === "youtube/download" && method === "POST") {
      if (!providers.youtubeDownload) {
        return fail("YOUTUBE_DOWNLOAD_API_KEY is not configured.", 503);
      }
      if (!(await allow("yt-dl", owner, 15))) return many();
      try {
        return sendJson(res, await getYouTubeDownloadLinks(body?.id));
      } catch (e) {
        return fail(e.message, 502);
      }
    }

    // Fullscreen Browser Branch (Playwright / remote CDP)
    if (path === "browser/session" && method === "POST") {
      if (!(await allow("browser-start", owner, 15))) return many();
      try {
        return sendJson(
          res,
          await startBrowserSession(owner, body?.url, body?.width, body?.height),
        );
      } catch (e) {
        return fail(e.message || "Could not start browser session.", 503);
      }
    }
    if (path === "browser/action" && method === "POST") {
      try {
        return sendJson(res, await runBrowserAction(owner, body?.sessionId, body?.action));
      } catch (e) {
        return fail(e.message || "Browser action failed.", 400);
      }
    }
    if (path === "browser/frame" && method === "GET") {
      try {
        const sid = reqUrl.searchParams.get("sessionId") || "";
        const { buffer, url, title } = await captureBrowserFrame(owner, sid);
        res.writeHead(200, {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, no-store",
          "X-Wing-Url": encodeURIComponent(url || ""),
          "X-Wing-Title": encodeURIComponent(title || ""),
        });
        res.end(buffer);
        return;
      } catch (e) {
        return fail(e.message || "Frame unavailable.", 404);
      }
    }
    if (path === "browser/session" && method === "DELETE") {
      await closeBrowserSession(owner, reqUrl.searchParams.get("sessionId") || "");
      return sendJson(res, { ok: true });
    }

    return fail("Unknown endpoint.", 404);
  } catch (e) {
    console.error("[WingOS Server]", e.name, Number.isInteger(e.code) ? e.code : "");
    return fail(
      e?.message?.includes("MongoDB driver")
        ? e.message
        : "Service unavailable. Check server configuration and try again.",
      503,
    );
  }
});

server.listen(PORT, HOST, () => {
  if (!ready) console.error("Missing auth settings:", missingAuth.join(", "));
  console.log(`WingOS Backend running on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${server.address().port} (db=${dbMode}, authOrigin=${origin})`);
});
