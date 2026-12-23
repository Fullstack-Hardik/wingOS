// Run against a disposable local database and fixture OAuth configuration.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = "http://localhost:3000";
async function request(
  path,
  { cookie, body, origin = base, method = body ? "POST" : "GET" } = {},
) {
  const headers = { origin, "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return fetch(base + "/api/" + path, {
    headers,
    method,
    redirect: "manual",
    body: body ? JSON.stringify(body) : undefined,
  });
}
const project = { name: "Web tests", url: "localhost:5173", authorized: true };
assert.equal((await request("projects")).status, 401);
assert.equal(
  (
    await request("projects", {
      body: project,
      origin: "https://other.example",
    })
  ).status,
  403,
);
assert.equal(
  (await request("projects", { body: { data: "a".repeat(8500) } })).status,
  400,
);
async function account() {
  const response = await request("auth/sign-up/email", {
    body: {
      name: "QA",
      email: randomUUID() + "@example.org",
      password: randomUUID(),
    },
  });
  assert.equal(response.status, 200);
  const header = response.headers.get("set-cookie");
  assert.match(header, /httponly/i);
  assert.match(header, /samesite=lax/i);
  return header.split(";")[0];
}
const owner = await account(),
  other = await account();
assert.equal(
  (
    await request("projects", {
      body: { ...project, authorized: false },
      cookie: owner,
    })
  ).status,
  400,
);
const created = await request("projects", { body: project, cookie: owner });
assert.equal(created.status, 201);
const { id } = await created.json();
assert.equal(
  (await (await request("projects", { cookie: other })).json()).projects.length,
  0,
);
assert.equal(
  (await request("projects/" + id, { method: "DELETE", cookie: other })).status,
  404,
);
assert.equal(
  (await request("projects/" + id, { method: "DELETE", cookie: owner })).status,
  200,
);
assert.equal(
  (await request("explain", { body: {}, cookie: owner })).status,
  503,
);
for (const provider of ["google", "github"]) {
  const response = await request("auth/sign-in/social", { body: { provider } });
  assert.equal(response.status, 200);
  const url = new URL((await response.json()).url);
  assert.equal(
    url.hostname,
    provider === "google" ? "accounts.google.com" : "github.com",
  );
  assert.equal(
    url.searchParams.get("redirect_uri"),
    base + "/api/auth/callback/" + provider,
  );
  assert.ok(url.searchParams.get("state"));
  console.log(provider, "redirect OK");
}
assert.equal(
  (await request("auth/sign-out", { cookie: owner, body: {} })).status,
  200,
);
assert.equal((await request("projects", { cookie: owner })).status, 401);
let limited = false;
for (let i = 0; i < 16; i++)
  if ((await request("auth/sign-in/email", { body: {} })).status === 429) {
    limited = true;
    break;
  }
assert(limited);
console.log(
  "Origin, size, session, ownership, authorization and throttling checks passed.",
);
