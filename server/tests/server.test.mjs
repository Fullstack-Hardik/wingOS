import test from "node:test";
import assert from "node:assert/strict";
import {
  target,
  apiTarget,
  browserTarget,
  safeNextPath,
  videoID,
  readReport,
  insights,
  analyzeCode,
  eligible,
  matchRoute,
  scrub,
} from "../inspect-utils.mjs";
import { isPrivateOrReservedIP, isLoopbackHost } from "../net-guard.mjs";
import { htmlInfo } from "../page-info.mjs";

test("normalizes localhost, IPv6 loopback, and TLS origins", () => {
  assert.equal(target("localhost:5173"), "http://localhost:5173/");
  assert.equal(target("127.0.0.1:8000"), "http://127.0.0.1:8000/");
  assert.equal(target("[::1]:3001"), "http://[::1]:3001/");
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
  ]) {
    assert.throws(() => target(value));
  }
});

test("apiTarget permits query strings and resolves relative paths", () => {
  assert.equal(
    apiTarget("/api/users?page=2&limit=10", "http://localhost:5173/"),
    "http://localhost:5173/api/users?page=2&limit=10",
  );
  assert.equal(
    apiTarget("https://api.example.com/v1/items?active=true"),
    "https://api.example.com/v1/items?active=true",
  );
  assert.throws(() => apiTarget("https://user:pass@api.example.com/v1"));
});

test("browserTarget distinguishes URLs from search queries", () => {
  assert.deepEqual(browserTarget("localhost:5173"), {
    kind: "url",
    value: "http://localhost:5173/",
  });
  assert.deepEqual(browserTarget("github.com/Fullstack-Hardik/wingOS"), {
    kind: "url",
    value: "https://github.com/Fullstack-Hardik/wingOS",
  });
  assert.deepEqual(browserTarget("nextjs app router docs"), {
    kind: "search",
    value: "nextjs app router docs",
  });
});

test("safeNextPath prevents open redirects", () => {
  assert.equal(safeNextPath("/browser"), "/browser");
  assert.equal(safeNextPath("/youtube"), "/youtube");
  assert.equal(safeNextPath("https://evil.com"), "/workspace");
  assert.equal(safeNextPath("//evil.com"), "/workspace");
});

test("net-guard blocks private, metadata, and loopback IPs appropriately", () => {
  assert.equal(isLoopbackHost("localhost"), true);
  assert.equal(isLoopbackHost("::1"), true);
  assert.equal(isPrivateOrReservedIP("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIP("10.0.0.1"), true);
  assert.equal(isPrivateOrReservedIP("192.168.1.5"), true);
  assert.equal(isPrivateOrReservedIP("172.16.0.10"), true);
  assert.equal(isPrivateOrReservedIP("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIP("8.8.8.8"), false);
});

test("video embeds only extract a valid YouTube ID", () => {
  for (const url of [
    "youtu.be/M7lc1UVf-VE",
    "https://www.youtube.com/watch?v=M7lc1UVf-VE&t=5",
    "youtube.com/shorts/M7lc1UVf-VE",
  ]) {
    assert.equal(videoID(url), "M7lc1UVf-VE");
  }
  assert.equal(videoID("https://youtube.com.example.org/watch?v=M7lc1UVf-VE"), "");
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

test("static paths match Express, Fastify, Next App Router, and Pages API handlers", () => {
  const code = analyzeCode(
    "src/app/api/users/[id]/route.ts",
    "// app.get('/admin',fn)\nexport async function GET(){}\nfastify.post('/users/:id',fn)\ntry{}catch{}",
  );
  assert.equal(code.routes.length, 2);
  assert.equal(code.notes.length, 1);
  const pagesCode = analyzeCode("src/pages/api/orders/[id].js", "export default function h(){}");
  assert.equal(pagesCode.routes[0].path, "/api/orders/:id");
  const row = { path: "example.org/api/users/3", status: 500, method: "GET", ms: 1000 };
  assert(matchRoute(code.routes[0], row));
  assert(!matchRoute(code.routes[1], row));
  const result = insights([row], [{ kind: "error", message: "test" }], code);
  assert.match(result.findings[0].detail, /line 2/);
  assert.equal(result.summary.slow, 1);
  assert.equal(result.summary.errors, 1);
  assert.equal(result.summary.failed, 1);
});

test("htmlInfo extracts SEO metadata safely", () => {
  const info = htmlInfo(
    '<html lang="en"><head><title>WingOS</title><meta name="description" content="desc"><meta name="viewport" content="width=device-width"><meta property="og:title" content="OG"><meta property="og:image" content="https://example.com/a.png"><link rel="canonical" href="https://example.com/"></head><body><h1>One</h1><h2>Two</h2><img><img alt=""><a href="/">Home</a><script>throw Error()</script></body></html>',
  );
  assert.equal(info.title, "WingOS");
  assert.equal(info.description, true);
  assert.equal(info.viewport, true);
  assert.equal(info.ogTitle, "OG");
  assert.equal(info.ogImage, true);
  assert.equal(info.canonical, "https://example.com/");
  assert.equal(info.lang, "en");
  assert.equal(info.h1, 1);
  assert.equal(info.h2, 1);
  assert.equal(info.images, 2);
  assert.equal(info.missingAlt, 1);
});

test("file limits omit sensitive inputs and empty data invents nothing", () => {
  for (const p of [".env", "src/secrets.js", "lib/node_modules/a.js", ".git/code.js"]) {
    assert(!eligible(p));
  }
  assert(!eligible("app.js", 250001));
  assert(eligible("src/app.tsx"));
  assert(!scrub("Authorization: Bearer private").includes("private"));
  assert.deepEqual(insights([], [], { routes: [], notes: [] }).findings, []);
});

test("maps literal Node path comparisons and skips test fixtures", () => {
  const source = `const path = reqUrl.pathname.slice("/api/".length);
  if (path === "projects" && method === "POST") {}`;
  assert.deepEqual(analyzeCode("server/index.mjs", source).routes,
    [{ file: "server/index.mjs", line: 2, method: "POST", path: "/api/projects" }]);
  assert.equal(eligible("server/tests/routes.test.js"), false);
  assert.equal(safeNextPath("/\t/other.example"), "/workspace");
});

test("HAR timing breakdown omits unavailable phases, cookies and response payloads",()=>{
  const sample={request:{url:"https://example.org/a?foo=hidden",method:"GET"},time:78,
    timings:{dns:-1,connect:10,wait:58.5,receive:9},response:{content:{size:120,text:"hidden"},httpVersion:"h2",status:200}};
  const row=readReport(JSON.stringify({log:{entries:[sample]}})).network[0];
  assert.deepEqual(row.timings,{connect:10,wait:59,receive:9});
  assert.equal(row.bytes,120);
  assert.equal(row.protocol,"h2");
  assert(!JSON.stringify(row).includes("hidden"));
});
