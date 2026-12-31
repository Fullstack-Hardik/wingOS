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

test(
  "account lifecycle, CORS preflight, indexed /search, project ownership and proxy",
  { timeout: 35000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "wingos-"));
    const origin = "http://localhost:3000";
    const server = spawn(
      process.execPath,
      [
        "--import",
        new URL("./github-fixture.mjs", import.meta.url).href,
        fileURLToPath(new URL("../index.mjs", import.meta.url)),
      ],
      {
        env: {
          PORT: "0",
          HOST: "127.0.0.1",
          BETTER_AUTH_URL: origin,
          WINGOS_DATA_DIR: dir,
          GOOGLE_CLIENT_ID: "google-test",
          GOOGLE_CLIENT_SECRET: crypto.randomUUID(),
          GITHUB_CLIENT_ID: "test-client",
          GITHUB_CLIENT_SECRET: crypto.randomUUID(),
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    t.after(async () => {
      if (server.exitCode === null && server.kill()) await once(server, "exit");
      rmSync(dir, { recursive: true, force: true });
    });
    const [log] = await once(server.stdout, "data", {
      signal: AbortSignal.timeout(15000),
    });
    const base = String(log).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
    const request = (
      path,
      body,
      cookie = "",
      method = body ? "POST" : "GET",
      site = origin,
    ) =>
      fetch(base + "/api/" + path, {
        method,
        headers: { origin: site, "Content-Type": "application/json", cookie },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: "manual",
      });

    assert.equal((await request("projects")).status, 401);
    assert.equal((await request("ai/models")).status,401);
    assert.equal((await request("search?q=Service")).status, 401);
    for (const path of ["auth/sign-up/email", "auth/sign-in/email"]) {
      assert.equal((await request(path, {})).status, 404);
    }

    // CORS & Preflight integration checks (allowed origin vs disallowed secondary origin)
    const allowedPreflight = await fetch(base + "/api/projects", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    });
    assert.equal(allowedPreflight.status, 204);
    assert.equal(allowedPreflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(allowedPreflight.headers.get("access-control-allow-credentials"), "true");
    assert.match(allowedPreflight.headers.get("vary") || "", /Origin/);
    assert.match(allowedPreflight.headers.get("access-control-expose-headers") || "", /Server-Timing/);

    const evilPreflight = await fetch(base + "/api/projects", {
      method: "OPTIONS",
      headers: { Origin: "https://example.org", "Access-Control-Request-Method": "POST" },
    });
    assert.equal(evilPreflight.status, 403);
    assert.equal(evilPreflight.headers.get("access-control-allow-origin"), null);
    assert.match(evilPreflight.headers.get("vary") || "", /Origin/);

    const social = "auth/sign-in/social";
    assert.equal(
      (
        await request(
          social,
          { provider: "github" },
          "",
          "POST",
          "https://example.org",
        )
      ).status,
      403,
    );
    assert.equal(
      (await request(social, { provider: "github", scope: "repo" })).status,
      400,
    );
    assert.equal((await request("auth/link-social", {})).status, 401);
    const google = await request(social, { provider: "google" });
    const dest = new URL((await google.json()).url);
    assert.equal(dest.origin, "https://accounts.google.com");
    assert.equal(
      dest.searchParams.get("redirect_uri"),
      origin + "/api/auth/callback/google",
    );

    async function account(id) {
      const start = await request(social, {
        provider: "github",
        next: "//example.org",
      });
      const url = new URL((await start.json()).url);
      assert.equal(url.origin, "https://github.com");
      assert.ok(
        !url.searchParams.get("scope")?.split(/[ ,]+/).includes("repo"),
      );
      const state = url.searchParams.get("state");
      assert.ok(state);
      const cookies = start.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      const callback = await request(
        "auth/callback/github?" + new URLSearchParams({ code: id, state }),
        undefined,
        cookies,
      );
      assert.equal(callback.headers.get("location"), origin + "/workspace");
      const session = callback.headers
        .getSetCookie()
        .find((c) => c.includes("session_token="));
      assert.match(session, /HttpOnly/i);
      return session.split(";")[0];
    }

    const first = await account("101");
    // Verify covering index prevents TEMP B-TREE sorting in SQLite.
    const sqlite = new DatabaseSync(join(dir, "data.sqlite"), { readOnly: true });
    const plan = sqlite
      .prepare(
        "EXPLAIN QUERY PLAN SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=? ORDER BY updated DESC, created DESC LIMIT 100",
      )
      .all("u1")
      .map((r) => r.detail);
    sqlite.close();
    assert.ok(
      plan.some((d) => /USING INDEX wing_owner_updated/i.test(d)),
      "Expected wing_owner_updated index, got: " + plan.join("; "),
    );
    assert.ok(
      !plan.some((d) => /TEMP B-TREE/i.test(d)),
      "Unexpected TEMP B-TREE sort: " + plan.join("; "),
    );

    const link = await request(
      "auth/link-social",
      { privateAccess: true },
      first,
    );
    const scopes = new URL((await link.json()).url).searchParams.get("scope");
    assert.ok(scopes.split(/[ ,]+/).includes("repo"));
    const scan = await request("github/repo", { repo: "private/demo" }, first);
    assert.equal((await scan.json()).routes.length, 1);
    const repos = await (
      await request("github/repos", undefined, first)
    ).json();
    assert.deepEqual(
      repos.repos?.map((x) => x.name),
      ["owner/demo", "private/demo"],
    );
    assert.equal(
      (
        await request(
          "proxy-request",
          { method: "INVALID", url: "https://example.org" },
          first,
        )
      ).status,
      400,
    );

    const catalog=await (await request("ai/models",undefined,first)).json();
    assert.deepEqual(catalog.modes.map(m=>m.id),["fast","balanced","deep"]);
    for(const mode of catalog.modes)assert.deepEqual(Object.keys(mode),["id","model"]);
    const project = {
      name: "Service",
      authorized: true,
      repo: "https://github.com/owner/app.git",
    };
    assert.equal(
      (await request("projects", { ...project, repo: "" }, first)).status,
      201,
    );
    const created = await (await request("projects", project, first)).json();
    assert.equal(created.repo, "owner/app");

    // Indexed /api/search integration check + timing header
    const searchRes = await request("search?q=Service&env=local", undefined, first, "GET");
    assert.equal(searchRes.status, 200);
    assert.match(searchRes.headers.get("server-timing") || "", /search;dur=/);
    const searchData = await searchRes.json();
    assert.equal(searchData.usesIndex, true);
    assert.ok(searchData.projects.some((p) => p.id === created.id));

    const second = await account("102");
    const tokenPath="projects/"+created.id+"/connection/token";
    assert.equal((await request(tokenPath,{},second)).status,404);
    const issue=async()=>{
      const res=await request(tokenPath,{},first);
      assert.equal(res.status,200);
      assert.match(res.headers.get("cache-control"),/no-store/);
      const {token}=await res.json();
      assert.match(token,/^wos_[a-f0-9]{64}$/);
      return token;
    };
    const heartbeat=key=>fetch(base+"/api/ingest/heartbeat",{method:"POST",headers:{"x-wingos-key":key,"content-type":"application/json"},body:"{}"});
    const previous=await issue();
    assert.equal((await heartbeat(previous)).status,200);
    const current=await issue();
    assert.notEqual(current,previous);
    assert.equal((await heartbeat(previous)).status,401);
    assert.equal((await heartbeat(current)).status,200);
    assert.deepEqual(
      (await (await request("projects", undefined, second)).json()).projects,
      [],
    );
    assert.deepEqual(
      (await (await request("search?q=Service", undefined, second, "GET")).json()).projects,
      [],
    );
    assert.equal(
      (await request("projects/" + created.id, project, second, "PATCH")).status,
      404,
    );
    assert.equal(
      (await request("projects/" + created.id, undefined, second, "DELETE")).status,
      404,
    );

    const report = {
      label: "BaselineCORS",
      summary: {
        requests: 0,
        failed: 0,
        slow: 0,
        errors: 0,
        routes: 0,
        notes: 0,
        statuses: [],
      },
      payload: { network: [], events: [] },
    };
    assert.equal(
      (await request("projects/" + created.id + "/reports", report, first)).status,
      201,
    );
    assert.equal(
      (await (await request("search?q=BaselineCORS", undefined, first, "GET")).json()).reports.length,
      1,
    );
    assert.equal(
      (await (await request("history", undefined, first)).json()).reports.length,
      1,
    );
    assert.deepEqual(
      (await (await request("history", undefined, second)).json()).reports,
      [],
    );

    let proof = "";
    const fixture = createServer((req, res) => {
      res.setHeader("Content-Type", "text/plain");
      res.end(req.url === "/.well-known/wingos-verify.txt" ? proof : req.method);
    }).listen(0, "127.0.0.1");
    await once(fixture, "listening");
    t.after(() => fixture.close());
    for (const method of ["GET", "POST"]) {
      const url = "http://127.0.0.1:" + fixture.address().port + "/test";
      const result = await (
        await request("proxy-request", { url, method }, first)
      ).json();
      assert.equal(result.body, method);
    }

    const url = "http://127.0.0.1:" + fixture.address().port;
    const verify = data => request("traffic/verify-target", { url, projectId: created.id, method: "http", ...data }, first);
    const challenge = await verify({ action: "generate" });
    if (challenge.status === 404) {
      // The public server explicitly disables traffic testing in this release.
      assert.deepEqual(await challenge.json(), { error: "Coming soon" });
    } else {
      assert.ok(challenge.ok);
      const issued = await challenge.json();
      const token = issued.target.token;
      assert.equal((await verify({ token: "wingos-verify=stale" })).status, 409);
      proof = token + "-suffix";
      assert.equal((await verify({ token })).status, 403);
      proof = token + "\n";
      assert.equal((await (await verify({ token })).json()).target.verified, true);
    }

    for (const kind of ["performance", "full"]) {
      const queued = await request("audit/" + kind, { url: "file:///invalid", background: true }, first);
      assert.equal(queued.status, 400);
      const blocked = await request("audit/" + kind, { url: "https://192.168.1.1", background: true }, first);
      assert.equal(blocked.status, 202);
      const path = "inspect/jobs/" + (await blocked.json()).id;
      assert.equal((await request(path, undefined, second)).status, 404);
      const result = await (await request(path, undefined, first)).json();
      assert.equal(result.state, "failed");
    }
    assert.ok((await request("auth/sign-out", {}, first)).ok);
    assert.equal((await request("projects", undefined, first)).status, 401);
    assert.equal((await request("search?q=Service", undefined, first, "GET")).status, 401);

    // Better Auth limits sign-in attempts within a ten-second window.
    await new Promise((resolve) => setTimeout(resolve, 10500));
    const fresh = await account("101");
    for (let i = 0; i < 7; i++) await request(social, { provider: "unknown" });
    assert.equal((await request(social, { provider: "github" })).status, 429);
    assert.ok(
      (await (await request("projects", undefined, fresh)).json()).projects.some(
        (p) => p.id === created.id,
      ),
    );
  },
);
