import test from "node:test";
import assert from "node:assert/strict";
import { pendingJob, trackJob } from "../../client/lib/api.mjs";

test("a pending audit is scoped to the project URL and cleared on completion", async t => {
  const items = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable:true, value:{
    getItem:key=>items.get(key) ?? null,
    setItem:(key,value)=>items.set(key,value),
    removeItem:key=>items.delete(key)
  }});
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "sessionStorage", old);
    else delete globalThis.sessionStorage;
  });
  const id = crypto.randomUUID();
  const project = {id:"project",url:"https://example.org/"};
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "/api/inspect/jobs/" + id + "?checkpoint=1");
    return Response.json({state:"done",result:{status:"COMPLETED"}});
  });
  const request = trackJob(id, "full", {projectId:project.id,url:project.url});
  assert.equal(pendingJob(project).id, id);
  assert.equal(pendingJob({...project,url:"https://example.net/"}), undefined);
  assert.equal((await request).status, "COMPLETED");
  assert.equal(pendingJob(project), undefined);
});
