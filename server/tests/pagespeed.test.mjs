import test from "node:test";
import assert from "node:assert/strict";
import { pageSpeed, compareRuns } from "../pagespeed.mjs";

test("both reports remain independent and preserve zero",async()=>{
  const result = await compareRuns(async()=>({score:99}),async()=>({report:{score:0}}));
  assert.equal(result.score,0);
  assert.equal(result.localReport.score,99);
});
test("one provider may fail, two failures do not invent scores", async()=>{
  const fail=async()=>{throw Error("unavailable")};
  assert.equal((await compareRuns(fail,async()=>({report:{}}))).provider,"google");
  assert.equal((await compareRuns(async()=>({}),fail)).provider,"local");
  await assert.rejects(compareRuns(fail,fail));
});
test("Google privacy checks, categories, quota and device",async t=>{
  const url="https://1.1.1.1/";
  const mock=t.mock.method(globalThis,"fetch",async()=>({ok:false,status:429}));
  assert.ok((await pageSpeed(url,"mobile",null,"")).error);
  assert.ok((await pageSpeed(url+"?token=x","mobile",null,"dummy")).error);
  assert.ok((await pageSpeed("http://127.0.0.1/","mobile",null,"dummy")).error);
  assert.equal(mock.mock.callCount(),0);
  assert.match((await pageSpeed(url,"mobile",null,"dummy")).error,/quota/);
  const [endpoint,options]=mock.mock.calls[0].arguments;
  assert.equal(endpoint.searchParams.getAll("category").length,4);
  assert.equal(endpoint.searchParams.get("strategy"),"mobile");
  assert.equal(options.headers["X-Goog-Api-Key"],"dummy");
  assert.ok(!endpoint.href.includes("dummy"));
});

test("existing Render key enables PageSpeed while URL privacy still applies", async t => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {...old, GOOGLE_PAGESPEED_API_KEY:"", OGLE_PAGESPEED_API_KEY:"fixture"};
  const result = await pageSpeed("https://example.com/?private=1", "desktop");
  assert.match(result.error, /parameters private/);
});
