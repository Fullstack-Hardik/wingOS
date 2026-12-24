import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { fileURLToPath } from "node:url";
import { createServer } from "node:http";

test(
  "account lifecycle, project ownership and authenticated HTTP requests",
  { timeout: 30000 },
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
      signal: AbortSignal.timeout(8000),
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
        body: JSON.stringify(body),
        redirect: "manual",
      });
    assert.equal((await request("projects")).status, 401);
    for (const path of ["auth/sign-up/email", "auth/sign-in/email"]) {
      assert.equal((await request(path, {})).status, 404);
    }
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
    const preflight = (site) =>
      fetch(base + "/api/projects", {
        method: "OPTIONS",
        headers: { Origin: site, "Access-Control-Request-Method": "POST" },
      });
    assert.equal((await preflight("https://example.org")).status, 403);
    assert.equal(
      (await preflight(origin)).headers.get("access-control-allow-origin"),
      origin,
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
    const second = await account("102");
    assert.deepEqual(
      (await (await request("projects", undefined, second)).json()).projects,
      [],
    );
    assert.equal(
      (await request("projects/" + created.id, project, second, "PATCH"))
        .status,
      404,
    );
    assert.equal(
      (await request("projects/" + created.id, undefined, second, "DELETE"))
        .status,
      404,
    );
    const report = {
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
      (await request("projects/" + created.id + "/reports", report, first))
        .status,
      201,
    );
    assert.equal(
      (await (await request("history", undefined, first)).json()).reports
        .length,
      1,
    );
    assert.deepEqual(
      (await (await request("history", undefined, second)).json()).reports,
      [],
    );
    const fixture = createServer((req, res) => {
      res.setHeader("Content-Type", "text/plain");
      res.end(req.method);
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
    assert.ok((await request("auth/sign-out", {}, first)).ok);
    assert.equal((await request("projects", undefined, first)).status, 401);
    // Better Auth limits sign-in attempts within a ten-second window.
    await new Promise((resolve) => setTimeout(resolve, 10500));
    const fresh = await account("101");
    for (let i = 0; i < 7; i++) await request(social, { provider: "unknown" });
    assert.equal((await request(social, { provider: "github" })).status, 429);
    assert.equal(
      (await (await request("projects", undefined, fresh)).json()).projects[0]
        .id,
      created.id,
    );
  },
);
