import {
  database,
  origin,
  ready,
  providers,
  clientIP,
} from "../../../server/db.mjs";
import { target } from "../../../client/inspect.mjs";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
const fail = (error, status) => json({ error }, status);
const many = () => fail("Too many requests. Try again in a minute.", 429);
async function payload(req) {
  if (
    !/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") || "")
  )
    throw Error("JSON required");
  const reader = req.body?.getReader();
  if (!reader) throw Error("Missing body");
  let size = 0,
    raw = "",
    decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 8192) {
      await reader.cancel();
      throw Error("Payload too large");
    }
    raw += decoder.decode(value, { stream: true });
  }
  return JSON.parse(raw + decoder.decode());
}
const count = z.number().int().min(0).max(10000);
const bodySchema = z.object({
  question: z.string().trim().min(1).max(500),
  summary: z.object({
    requests: count,
    failed: count,
    slow: count,
    errors: count,
    routes: count,
    notes: count,
    statuses: z.array(z.number().int().min(0).max(599)).max(20),
  }),
});
async function ask(body) {
  if (!providers.ai) return fail("Gemini is not configured.", 503);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success)
    return fail("Check your question and request counts.", 400);
  const { question, summary } = parsed.data;
  const prompt =
    "You are the WingOS debugging helper. Explain only the supplied signals, separate hypotheses from observations, and give up to three specific checks for the developer’s own app. A zero status means unreadable, not a proven outage. Use the language of the question. No secrets or tool calls. Keep under 150 words.";
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      process.env.GEMINI_MODEL +
      ":generateContent",
    {
      method: "POST",
      signal: AbortSignal.timeout(18000),
      headers: {
        "x-goog-api-key": process.env.GEMINI_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: prompt }] },
        contents: [
          {
            role: "user",
            parts: [{ text: JSON.stringify({ summary, question }) }],
          },
        ],
        generationConfig: { maxOutputTokens: 1200 },
      }),
    },
  );
  if (!response.ok)
    return fail("Gemini is unavailable. Check the model, quota and key.", 502);
  const answer = (await response.json()).candidates?.[0]?.content?.parts
    ?.filter((p) => !p.thought)
    .map((p) => p.text)
    .join("\n")
    .slice(0, 4000);
  return answer
    ? json({ answer })
    : fail("No model answer. Try rephrasing the question.", 502);
}
async function handle(req, { params }) {
  const path = (await params).path.join("/");
  const method = req.method;
  if (path === "config" && method === "GET") return json({ ready, providers });
  if (path === "session" && method === "GET" && !ready)
    return json({ active: false });
  if (!ready)
    return fail(
      "Hosted sign-in needs a database, canonical URL and auth secret.",
      503,
    );
  if (method !== "GET" && req.headers.get("origin") !== origin)
    return fail("Origin not allowed.", 403);
  try {
    const { auth, allow, query } = await database(),
      ip = clientIP(req);
    if (!(await allow("all", ip, 180))) return many();
    let body;
    if (method === "POST") {
      try {
        body = await payload(req);
      } catch {
        return fail("Send valid JSON up to 8 KB.", 400);
      }
    }
    if (path.startsWith("auth/")) {
      const routes =
        method === "GET"
          ? [
              "auth/callback/google",
              "auth/callback/github",
              "auth/verify-email",
              "auth/error",
            ]
          : method === "POST"
            ? [
                "auth/sign-in/social",
                "auth/sign-in/email",
                "auth/sign-up/email",
                "auth/sign-out",
              ]
            : [];
      if (!routes.includes(path)) return fail("Unknown endpoint.", 404);
      if (method === "POST" && path !== "auth/sign-out") {
        if (!(await allow("login", ip, 12))) return many();
        if (path.endsWith("email") && !providers.email)
          return fail("Email is disabled.", 403);
        if (
          path.endsWith("email") &&
          !(await allow("email", String(body?.email).toLowerCase().trim(), 6))
        )
          return many();
        const credentials = path.endsWith("/social")
          ? z.object({ provider: z.enum(["google", "github"]) })
          : z.object({
              email: z.string().email().max(254),
              password: z.string().min(1).max(128),
              name: z.string().trim().min(1).max(80).optional(),
            });
        const parsed = credentials.safeParse(body);
        if (!parsed.success) return fail("Invalid sign-in details.", 400);
        if (parsed.data.provider && !providers[parsed.data.provider])
          return fail("Provider not configured.", 503);
        body = {
          ...parsed.data,
          callbackURL: origin + "/workspace",
          ...(path.endsWith("/social")
            ? { errorCallbackURL: origin + "/login?error=oauth" }
            : {}),
        };
      }
      const headers = new Headers({ "x-wingos-ip": ip });
      for (const k of [
        "cookie",
        "user-agent",
        "origin",
        "sec-fetch-site",
        "content-type",
      ])
        if (req.headers.has(k)) headers.set(k, req.headers.get(k));
      const url = origin + "/api/" + path + new URL(req.url).search;
      const result = await auth.handler(
        new Request(url, {
          method,
          headers,
          body: method === "POST" ? JSON.stringify(body) : undefined,
        }),
      );
      result.headers.set("Cache-Control", "no-store");
      return result;
    }
    const session = await auth.api.getSession({ headers: req.headers });
    if (path === "session" && method === "GET")
      return json({ active: !!session });
    if (!session) return fail("Sign in to open your projects.", 401);
    const owner = session.user.id;
    if (path === "projects" && method === "GET") {
      const projects = await query(
        "SELECT id,name,url,created FROM wing_projects WHERE owner=$1 ORDER BY created DESC",
        [owner],
      );
      return json({
        projects,
        user: { name: session.user.name, email: session.user.email },
        ai: providers.ai,
      });
    }
    if (path === "projects" && method === "POST") {
      if (!(await allow("create", owner, 15))) return many();
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 64 || body?.authorized !== true)
        return fail("Add a project name and confirm permission.", 400);
      let url;
      try {
        url = target(body.url);
        if (new URL(url).origin === origin) throw Error();
      } catch {
        return fail(
          "Enter a different, clean HTTPS or localhost URL without a query.",
          400,
        );
      }
      const id = crypto.randomUUID();
      const rows = await query(
        "INSERT INTO wing_projects(id,owner,name,url,created) SELECT $1,$2,$3,$4,$5 WHERE (SELECT COUNT(*) FROM wing_projects WHERE owner=$2)<50 RETURNING id,name,url,created",
        [id, owner, name, url, Date.now()],
      );
      return rows.length
        ? json(rows[0], 201)
        : fail("Remove a project to make room. Limit 50.", 409);
    }
    if (/^projects\/[a-f0-9-]{36}$/.test(path) && method === "DELETE") {
      const removed = await query(
        "DELETE FROM wing_projects WHERE owner=$1 AND id=$2 RETURNING id",
        [owner, path.split("/")[1]],
      );
      return removed.length
        ? json({ ok: true })
        : fail("Project not found.", 404);
    }
    if (path === "explain" && method === "POST") {
      if (!(await allow("ai", owner, 5)) || !(await allow("ai-ip", ip, 15)))
        return many();
      return await ask(body);
    }
    return fail("Unknown endpoint.", 404);
  } catch (e) {
    if (process.env.NODE_ENV === "development")
      console.error(e.name, e.code || "", e.message?.slice(0, 120));
    return fail(
      "Service unavailable. Check server configuration and try again.",
      503,
    );
  }
}
export { handle as GET, handle as POST, handle as DELETE };
