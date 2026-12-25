import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";

test("account lifecycle, CORS preflight, indexed /search, project ownership, and proxy", { timeout: 30000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "wingos-"));
  const origin = "http://localhost:3000";
  const server = spawn(process.execPath, [fileURLToPath(new URL("../index.mjs", import.meta.url))], {
    env: { PORT: "0", HOST: "127.0.0.1", BETTER_AUTH_URL: origin, WINGOS_DATA_DIR: dir,
      GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: crypto.randomUUID() },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(async () => {
    if (server.exitCode === null && server.kill()) await once(server, "exit");
    rmSync(dir, { recursive: true, force: true });
  });
  const [log] = await once(server.stdout, "data", { signal: AbortSignal.timeout(20000) });
  const base = String(log).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const request = (path, body, cookie = "", method = body ? "POST" : "GET", site = origin) =>
    fetch(base + "/api/" + path, {
      method, headers: { origin: site, "Content-Type": "application/json", cookie },
      body: body !== undefined ? JSON.stringify(body) : undefined, redirect: "manual",
    });

  // 1. CORS & Preflight integration checks (allowed origin vs disallowed secondary origin)
  const allowedPreflight = await fetch(base + "/api/projects", {
    method: "OPTIONS",
    headers: { origin, "Access-Control-Request-Method": "POST" },
  });
  assert.equal(allowedPreflight.status, 204);
  assert.equal(allowedPreflight.headers.get("access-control-allow-origin"), origin);
  assert.equal(allowedPreflight.headers.get("access-control-allow-credentials"), "true");
  assert.match(allowedPreflight.headers.get("vary") || "", /Origin/);
  assert.match(allowedPreflight.headers.get("access-control-expose-headers") || "", /Server-Timing/);

  const evilPreflight = await fetch(base + "/api/projects", {
    method: "OPTIONS",
    headers: { origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
  });
  assert.equal(evilPreflight.status, 403);
  assert.equal(evilPreflight.headers.get("access-control-allow-origin"), null);
  assert.match(evilPreflight.headers.get("vary") || "", /Origin/);

  const credentials = { name: "Tester", email: "user@example.org", password: crypto.randomUUID() };
  const signup = "auth/sign-up/email";
  assert.equal((await request("projects")).status, 401);
  assert.equal((await request(signup, credentials, "", "POST", "https://example.org")).status, 403);
  assert.equal((await request(signup, { ...credentials, password: "short" })).status, 400);
  const oauth = await request("auth/sign-in/social", { provider: "github" });
  assert.equal(new URL((await oauth.json()).url).origin, "https://github.com");

  async function account(path, fields) {
    const res = await request(path, fields);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    const header = res.headers.get("set-cookie");
    assert.match(header, /HttpOnly/i);
    return header.split(";")[0];
  }
  const first = await account(signup, credentials);
  const db = new DatabaseSync(join(dir, "data.sqlite"), { readOnly: true });
  const row = db.prepare('SELECT password FROM account JOIN user ON user.id = account.userId WHERE email=?').get(credentials.email);
  const plan = db
    .prepare("EXPLAIN QUERY PLAN SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=? ORDER BY updated DESC, created DESC LIMIT 100")
    .all("u1")
    .map((r) => r.detail);
  db.close();
  assert.ok(row.password && row.password !== credentials.password);
  // Verify covering index prevents TEMP B-TREE sorting in SQLite.
  assert.ok(plan.some((d) => /USING INDEX wing_owner_updated/i.test(d)), "Expected wing_owner_updated index, got: " + plan.join("; "));
  assert.ok(!plan.some((d) => /TEMP B-TREE/i.test(d)), "Unexpected TEMP B-TREE sort: " + plan.join("; "));

  assert.equal((await request(signup, credentials)).ok, false);
  const project = { name: "Service", authorized: true, repo: "https://github.com/owner/app.git" };
  assert.equal((await request("projects", { ...project, repo: "" }, first)).status, 400);
  const created = await (await request("projects", project, first)).json();
  assert.equal(created.repo, "owner/app");

  // 2. Indexed /api/search integration check + timing header
  const searchRes = await request("search?q=Service&env=local", undefined, first, "GET");
  assert.equal(searchRes.status, 200);
  assert.match(searchRes.headers.get("server-timing") || "", /search;dur=/);
  const searchData = await searchRes.json();
  assert.equal(searchData.usesIndex, true);
  assert.equal(searchData.projects.length, 1);
  assert.equal(searchData.projects[0].id, created.id);

  const second = await account(signup, { ...credentials, email: "second@example.org" });
  assert.deepEqual((await (await request("projects", undefined, second)).json()).projects, []);
  // Tenant isolation on /api/search
  assert.deepEqual((await (await request("search?q=Service", undefined, second, "GET")).json()).projects, []);
  assert.equal((await request("projects/" + created.id, project, second, "PATCH")).status, 404);
  assert.equal((await request("projects/" + created.id, undefined, second, "DELETE")).status, 404);

  const fixture = createServer((req, res) => {
    res.setHeader("Content-Type", "text/plain");
    res.end(req.method);
  }).listen(0, "127.0.0.1");
  await once(fixture, "listening");
  t.after(() => fixture.close());
  for (const method of ["GET", "POST"]) {
    const url = "http://127.0.0.1:" + fixture.address().port + "/test";
    const result = await (await request("proxy-request", { url, method }, first)).json();
    assert.equal(result.body, method);
  }
  assert.ok((await request("auth/sign-out", {}, first)).ok);
  assert.equal((await request("projects", undefined, first)).status, 401);
  assert.equal((await request("search?q=Service", undefined, first, "GET")).status, 401);
  const login = "auth/sign-in/email";
  assert.equal((await request(login, { ...credentials, password: crypto.randomUUID() })).status, 401);
  const fresh = await account(login, credentials);
  assert.equal((await (await request("projects", undefined, fresh)).json()).projects[0].id, created.id);
});
