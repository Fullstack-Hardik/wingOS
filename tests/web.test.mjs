import test from "node:test";
import assert from "node:assert/strict";
import {
  target,
  videoID,
  readReport,
  insights,
  analyzeCode,
  eligible,
  matchRoute,
  scrub,
} from "../client/inspect.mjs";
test("normalizes localhost and TLS origins", () => {
  assert.equal(target("localhost:5173"), "http://localhost:5173/");
  assert.equal(target("example.org/path"), "https://example.org/path");
});
test("refuses URL credentials, cleartext remote targets, query and fragments", () => {
  for (const value of [
    "file:///tmp/test",
    "http://example.org",
    "https://x:y@example.org",
    "https://example.org/?a=1",
    "https://example.org/#secret",
    "javascript:alert(1)",
  ])
    assert.throws(() => target(value));
});
test("video embeds only extract a valid YouTube ID", () => {
  for (const url of [
    "youtu.be/M7lc1UVf-VE",
    "https://www.youtube.com/watch?v=M7lc1UVf-VE&t=5",
    "youtube.com/shorts/M7lc1UVf-VE",
  ])
    assert.equal(videoID(url), "M7lc1UVf-VE");
  assert.equal(
    videoID("https://youtube.com.example.org/watch?v=M7lc1UVf-VE"),
    "",
  );
});
test("HAR extraction discards credentials, body, headers and query", () => {
  const report = readReport(
    JSON.stringify({
      log: {
        entries: [
          {
            request: {
              url: "https://example.org/users/5?key=private",
              method: "GET",
              headers: [{ value: "private" }],
            },
            response: { status: 404, content: { text: "private" } },
            time: 28.5,
          },
        ],
      },
    }),
  );
  assert.deepEqual(report.network, [
    { method: "GET", path: "example.org/users/5", status: 404, ms: 29 },
  ]);
  assert(!JSON.stringify(report).includes("private"));
  assert.throws(() => readReport("{}"));
});
test("static paths match Express and Next handlers by method and segment", () => {
  const code = analyzeCode(
    "src/app/api/users/[id]/route.ts",
    "// app.get('/admin',fn)\nexport async function GET(){}\nrouter.post('/users/:id',fn)\ntry{}catch{}",
  );
  assert.equal(code.routes.length, 2);
  assert.equal(code.notes.length, 1);
  const row = {
    path: "example.org/api/users/3",
    status: 500,
    method: "GET",
    ms: 1000,
  };
  assert(matchRoute(code.routes[0], row));
  assert(!matchRoute(code.routes[1], row));
  const result = insights([row], [{ kind: "error", message: "test" }], code);
  assert.match(result.findings[0].detail, /line 2/);
  assert.equal(result.summary.slow, 1);
  assert.equal(result.summary.errors, 1);
  assert.equal(result.summary.failed, 1);
});
test("file and text limits omit common sensitive inputs", () => {
  for (const path of [
    ".env",
    "src/secrets.js",
    "lib/node_modules/a.js",
    ".git/code.js",
    "dist/x.js",
  ])
    assert(!eligible(path));
  assert(!eligible("app.js", 250001));
  assert(eligible("src/app.tsx"));
  assert(!scrub("Authorization: Bearer private").includes("private"));
});
test("empty data does not invent findings", () =>
  assert.deepEqual(insights([], [], { routes: [], notes: [] }).findings, []));
