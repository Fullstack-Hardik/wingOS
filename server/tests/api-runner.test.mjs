import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { executeServerApiRequest as run, withSlot } from "../api-runner.mjs";

test("local fixture preserves auth and target errors, limits bytes and isolates cookies", async t => {
  const token = "Bearer " + "a".repeat(1500);
  const server = createServer((req, res) => {
    res.writeHead(req.headers.authorization === token ? 422 : 401,
      { "Content-Type": "text/plain", "Set-Cookie": "private=value" });
    res.end("x".repeat(100000));
  });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const spec = { url: "http://127.0.0.1:" + server.address().port, method: "GET", headers: { Authorization: token } };
  await assert.rejects(run(spec), /localhost/);
  const result = await run(spec, { local: true });
  assert.equal(result.status, 422);
  assert.equal(result.body.length, 65536);
  assert.equal(result.limited, true);
  assert.equal(result.headers["set-cookie"], undefined);
  await assert.rejects(run({ ...spec, headers: { Test: "a".repeat(4097) } }, { local: true }), /header/);
});

test("owner and global limits recover after completion and errors", async () => {
  let unblock;
  const wait = new Promise(resolve => { unblock = resolve; });
  const hold = i => withSlot(i, () => wait);
  const jobs = [hold(0), hold(0)];
  await assert.rejects(hold(0), { status: 429 });
  for (let i = 1; i <= 6; i++) jobs.push(hold(i));
  await assert.rejects(hold(7), { status: 429 });
  unblock();
  await Promise.all(jobs);
  for (let i = 0; i < 4; i++) await assert.rejects(withSlot(0, () => { throw Error("fixture"); }), /fixture/);
  await hold(0);
});

test("redirects are returned and never followed", async t => {
  let calls = 0;
  const server = createServer((req, res) => {
    calls++;
    res.writeHead(302, { location: "/next" });
    res.end();
  });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const result = await run({ url: "http://127.0.0.1:" + server.address().port, method: "GET" }, { local: true });
  assert.equal(result.status, 302);
  assert.equal(calls, 1);
});
