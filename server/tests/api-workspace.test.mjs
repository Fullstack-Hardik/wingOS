import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { treeFor, detectFormat, bytesText, rowsFor, endpoints } from "../../client/features/api-testing/model.mjs";
import { readPreview } from "../../client/features/api-testing/preview.mjs";
import { executeServerApiRequest } from "../api-runner.mjs";

test("explorer keeps same file names in separate directories and prototype-like paths", () => {
  const files = [{ path: "app/api/route.js" }, { path: "app/admin/route.js" }, { path: "__proto__/a" }];
  const tree = treeFor(files);
  assert.equal(tree.get("app").get("api").get("route.js"), files[0]);
  assert.equal(tree.get("app").get("admin").get("route.js"), files[1]);
  assert.equal(tree.get("__proto__").get("a"), files[2]);
});

test("endpoint menu deduplicates by method and URL without copying query parameters", () => {
  const routes = [
    { method: "GET", path: "/v1" },
    { method: "POST", path: "/v1" },
    { method: "ANY", path: "/v2/:id" },
  ];
  const network = [
    { resourceType: "Fetch/XHR", method: "GET", url: "https://demo.test/v1?token=private" },
    { resourceType: "Images", url: "https://demo.test/image" },
  ];
  const menu = endpoints(routes, network, [], [], "https://demo.test/");
  assert.deepEqual(
    menu.map((r) => r.method + " " + r.url),
    [
      "GET https://demo.test/v1",
      "POST https://demo.test/v1",
      "GET https://demo.test/v2/:id",
      "GET https://demo.test/",
    ],
  );
  assert.equal(endpoints(routes, [], [], [], "")[0].url, "{{BASE_URL}}/v1");
});

test("format selection uses response type and graphs only select real numeric fields", () => {
  for (const [mime, label] of [
    ["text/markdown", "Markdown"],
    ["application/x-yaml", "YAML"],
    ["text/html", "HTML"],
    ["application/problem+json", "JSON"],
    ["text/javascript", "JavaScript"],
    ["application/xml", "XML"],
  ]) {
    assert.equal(detectFormat(mime), label);
  }
  const table = rowsFor({
    data: [
      { name: "Sample", count: 0 },
      { count: null, ratio: 1.25 },
    ],
  });
  assert.deepEqual(table.numeric, ["count", "ratio"]);
  assert.equal(table.rows[1].count, null);
  assert.equal(rowsFor([]).total, 0);
});

test("binary bytes round trip as Hex and Base64 without Unicode replacement in both modes", async (t) => {
  const bytes = Buffer.from([0, 255, 195, 128, 13, 10]);
  const server = createServer((req, res) => {
    res.setHeader("content-type", "application/octet-stream");
    res.end(bytes);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  for (const response of [
    await readPreview(await fetch(url), "application/octet-stream"),
    await executeServerApiRequest({ method: "GET", url }, { local: true }),
  ]) {
    assert.equal(response.body, bytes.toString("base64"));
    assert.equal(response.bytes, 6);
    assert.match(bytesText(response.body, true), /00 ff c3 80 0d 0a/);
  }
});

test("path parameters are encoded and response scripts are limited to known instructions", async () => {
  const { pathKeys, fillPath, parseChecks } = await import("../../client/features/api-testing/model.mjs");
  const template = "{{BASE_URL}}/items/:id/{slug}/[locale]";
  assert.deepEqual(pathKeys(template), ["id", "slug", "locale"]);
  assert.equal(
    fillPath(template, { id: "a/b", slug: "one two", locale: "en" }),
    "{{BASE_URL}}/items/a%2Fb/one%20two/en",
  );
  assert.equal(parseChecks("status 200\nms_below 1500\nexists items.0.id").length, 3);
  assert.throws(() => parseChecks("unknown()"));
});
