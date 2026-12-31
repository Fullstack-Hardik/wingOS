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
  const manual = await run({ url: "http://127.0.0.1:" + server.address().port, method: "GET", followRedirects: false }, { local: true });
  assert.equal(manual.status, 302);
  assert.equal(calls, 1);
  assert.equal(manual.redirect?.followed, false);
  const followed = await run({ url: "http://127.0.0.1:" + server.address().port, method: "GET", followRedirects: true }, { local: true });
  assert.equal(followed.status, 302);
  assert.equal(followed.redirect?.chain?.length, 5);
});

test("BSON response survives both transports with exact integer types",async t=>{
  const {serialize,Long}=await import("bson");
  const {readPreview,decodePreview}=await import("../../client/features/api-testing/preview.mjs");
  const bytes=serialize({id:Long.fromString("9007199254740993")});
  const server=createServer((req,res)=>{res.setHeader("Content-Type","application/bson");res.end(bytes)});
  server.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await once(server,"listening");
  const url="http://127.0.0.1:"+server.address().port;
  const browser={contentType:"application/bson",...await readPreview(await fetch(url),"application/bson")};
  const proxy=await run({url,method:"GET",headers:{}},{local:true});
  for(const response of [browser,proxy]){
    assert.equal(response.bytes,bytes.length);
    assert.equal(JSON.parse((await decodePreview(response)).body).id.$numberLong,"9007199254740993");
  }
  assert.match((await decodePreview({...browser,limited:true})).body,/Incomplete/);
});

test("network categories handle MIME data and signed media URLs",async()=>{
  const {resourceType}=await import("../../client/lib/network-evidence.mjs");
  assert.equal(resourceType({rawType:"Other",mimeType:"image/avif"}),"Images");
  assert.equal(resourceType({rawType:"fetch",url:"https://example.test/a.m3u8?t=1"}),"Media");
  assert.equal(resourceType({url:"https://example.test/manifest.json"}),"Manifest");
  assert.equal(resourceType({rawType:"XHR",mimeType:"application/json"}),"Fetch/XHR");
});

test("collection templates ignore scripts and omit authorization, query values and bodies",async()=>{
  const {importTemplates,exportTemplates}=await import("../../client/features/api-testing/collections.mjs");
  const items=importTemplates({item:[{item:[{name:"example",request:{url:{raw:"{{BASE_URL}}/api?token=private"},method:"POST",body:{raw:"private"},auth:{token:"private"}},event:[{script:{exec:["private"]}}]}]}]});
  assert.equal(items[0].url,"{{BASE_URL}}/api");
  assert.doesNotMatch(JSON.stringify(exportTemplates(items)),/private/);
});

test("custom credentials remain on the original origin",async t=>{
  let received;
  const dest=createServer((req,res)=>{received=req.headers;res.end("ok")});
  dest.listen(0,"127.0.0.1");
  await once(dest,"listening");
  const first=createServer((req,res)=>{
    res.writeHead(302,{location:"http://127.0.0.1:"+dest.address().port});
    res.end();
  });
  first.listen(0,"127.0.0.1");
  t.after(()=>{first.close();dest.close()});
  await once(first,"listening");
  const spec={url:"http://127.0.0.1:"+first.address().port,headers:{"X-App-Key":"dummy",Authorization:"Bearer example"}};
  const read=await run({...spec,method:"GET"},{local:true});
  assert.equal(read.status,200);
  assert.equal(received["x-app-key"],undefined);
  assert.equal(received.authorization,undefined);
  received=null;
  const write=await run({...spec,method:"POST",body:"example"},{local:true});
  assert.equal(write.status,302);
  assert.equal(received,null);
});
