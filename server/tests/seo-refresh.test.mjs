import test from "node:test";
import assert from "node:assert/strict";
import { auditContext, changedPaths } from "../../client/lib/audit-context.mjs";
import { trackJob } from "../../client/lib/api.mjs";
import { boundedKnowledge, chooseSourceCandidates } from "../ai-project-context.mjs";

test("current evidence retains all outcomes and redacts sample queries", () => {
  const statuses = ["error", "failed", "warning", "manual", "info", "passed"];
  const audits = statuses.map(status => ({status, id: status + "-id", items: [{url:"https://example.org/?private=123"}]}));
  const lab = { fetchedAt: 20, categories: { seo: { audits } }, metrics: {cls: 0} };
  const report = {repoAtRun:"abc", localReport: lab};
  const audit = auditContext(report, {id:"seo", local:true}, "def");
  const result = boundedKnowledge({audit});
  assert.equal(result.audit.source, "revision changed since audit");
  assert.equal(result.audit.metrics.cls, 0);
  for (const status of statuses) assert.equal(result.audit.groups.seo[status].ids, status + "-id");
  assert.equal(result.audit.examples.length, 3);
  assert.doesNotMatch(JSON.stringify(result), /private=123/);
  assert.equal(auditContext(lab, null, "abc", "offline").source, "sync failed");
});

test("changes require comparable snapshots and ignore sensitive files", () => {
  const tree = files => ({repo:"a/b",commit:"abc",files});
  const before = tree([{path:"a.js",sha:"1"},{path:"b.js",sha:"2"}]);
  const after = tree([{path:"a.js",sha:"3"},{path:"c.js",sha:"2"},{path:".env",sha:"5",sensitive:true}]);
  assert.equal(changedPaths(null,after),undefined);
  assert.equal(changedPaths(before,{...after,truncated:true}),undefined);
  const changes = changedPaths(before,after);
  assert.deepEqual(changes.files.map(x=>x.change),["modified","added","deleted"]);
  assert.deepEqual(chooseSourceCandidates({source:{changes}}).map(x=>x.file),["a.js","c.js"]);
});

function poll(t, results) {
  t.mock.method(globalThis, "setTimeout", fn => queueMicrotask(fn));
  t.mock.method(globalThis, "fetch", async () => {
    const next = results.shift();
    return typeof next === "number" ? new Response("", {status:next}) : Response.json(next);
  });
  return trackJob("a".repeat(36),"full",{});
}

test("transient 503 recovers the final result", async t => {
  assert.equal(await poll(t,[503,{state:"partial",result:"early"},503,{state:"done",result:"final"}]),"final");
});
test("sustained outage retains the measured checkpoint", async t => {
  assert.equal(await poll(t,[{state:"partial",result:"early"},...Array(6).fill(503)]),"early");
});
test("authorization failures are never converted to a successful audit", async t => {
  await assert.rejects(poll(t,[{state:"partial",result:"early"},403]),{status:403});
});
