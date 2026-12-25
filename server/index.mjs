import { createServer } from "node:http";
import { z } from "zod";
import {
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
  executeServerApiRequest,
  fetchRealtimeNews,
  callRapidApiPostman,
  repoSlug,
  fetchGitHubRepoRoutes,
  askGroqDualAgent,
  agentHealth,
  searchYouTube,
  getYouTubeVideo,
  getYouTubeDownloadLinks,
} from "./integrations.mjs";
import {
  getBrowserEngineStatus,
  startBrowserSession,
  runBrowserAction,
  captureBrowserFrame,
  closeBrowserSession,
} from "./browser-session.mjs";
import { target, apiTarget, safeNextPath } from "./inspect-utils.mjs";

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");

function sendJson(res, body, status = 200, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ...(status === 429 ? { "Retry-After": "60" } : {}),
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
  };
}

function getRequestOrigin(req) {
  const headerOrigin = req.headers.origin;
  if (headerOrigin && isAllowedOrigin(headerOrigin)) {
    return String(headerOrigin).replace(/\/+$/, "");
  }
  return origin;
}

const server = createServer(async (req, res) => {
  const reqStart = performance.now();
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
    return sendJson(res, await getBrowserEngineStatus());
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

    if (method === "GET" && path === "history") return sendJson(res,{reports:await db.history(owner)});
    if (method === "GET" && path === "agents") {
      if (!(await allow("health",owner,10))) return many();
      return sendJson(res,await agentHealth());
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
    if (method === "GET" && path === "github/repos") {
      if (!(await allow("repos",owner,20))) return many();
      const token = await githubToken();
      if (!token) return sendJson(res,{connected:false});
      const page = z.coerce.number().int().min(1).max(100).safeParse(reqUrl.searchParams.get("page") || 1);
      if (!page.success) return fail("Invalid page.");
      const response = await fetch("https://api.github.com/user/repos?affiliation=owner&sort=updated&per_page=50&page="+page.data,{
        headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","User-Agent":"WingOS"},
        redirect:"error",signal:AbortSignal.timeout(10000)
      });
      if (response.status===401) return sendJson(res,{connected:false});
      if (!response.ok) return fail("GitHub could not list repositories. Try a public URL or folder.",502);
      const rows=await response.json();
      return sendJson(res,{connected:true,privateAccess:response.headers.get("x-oauth-scopes")?.split(",").some(x=>x.trim()==="repo")||rows.some(r=>r.private),more:rows.length===50,repos:rows
        .map(r=>({name:r.full_name,private:!!r.private,language:r.language,branch:r.default_branch}))});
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
          !z.object({network:z.array(z.object({method:z.string(),path:z.string(),status:z.number(),ms:z.number().nullable().optional(),source:z.string().max(40).optional()})).max(150),
            events:z.array(z.object({kind:z.string(),message:z.string()})).max(80)}).safeParse(body?.payload).success) return fail("Invalid report.");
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
        body:z.string().max(60000).optional()}).strict().safeParse(body);
      if (!valid.success) return fail("Check method, URL, headers and body.");
      try {
        return sendJson(
          res,
          await executeServerApiRequest({
            url: apiTarget(body?.url),
            method: body?.method,
            headers: body?.headers,
            body: body?.body,
          }),
        );
      } catch (e) {
        return fail(e.message || "Proxy request failed.", 400);
      }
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
        return sendJson(res, await fetchGitHubRepoRoutes(body?.repo, await githubToken()));
      } catch (e) {
        return fail(e.message || "Could not analyze GitHub repository.", 400);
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
