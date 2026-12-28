import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";

test("Chromium captures real requests and a console error", {skip: process.env.WINGOS_BROWSER_TEST !== "1"}, async t => {
  const { runDeepWebsiteInspection } = await import("../inspector-engine.mjs");
  const server = createServer((req,res) => {
    if (req.url === "/") {
      res.writeHead(200, {"Content-Type":"text/html"});
      return res.end(`<link rel="manifest" href="/site.webmanifest"><link rel="stylesheet" href="/screen.css"><script src="/client.js"></script><div style="height:3200px"></div><img loading="lazy" src="/lazy.svg"><audio preload="auto" src="/clip.wav"></audio>`);
    }
    const mime={"/site.webmanifest":"application/manifest+json","/lazy.svg":"image/svg+xml","/clip.wav":"audio/wav"}[req.url];
    if(mime){res.writeHead(200,{"Content-Type":mime});return res.end("{}")}
    if (req.url === "/screen.css") {
      res.writeHead(200, {"Content-Type":"text/css"});
      return res.end("body{color:red}");
    }
    if (req.url === "/client.js") {
      res.writeHead(200, {"Content-Type":"application/javascript"});
      return res.end('console.error("fixture error");fetch("/data");fetch("/missing");');
    }
    res.writeHead(req.url === "/data" ? 200 : 404, {"Content-Type":"application/json"});
    res.end("{}");
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const result = await runDeepWebsiteInspection("http://127.0.0.1:"+server.address().port,{scroll:true,device:"mobile",throttle:"fast4g",disableCache:true,capturePreview:true});
  assert.equal(result.captureOptions?.throttle,"fast4g");
  assert.ok(!result.partial, result.warning);
  assert.match(result.preview?.dataUrl || "", /^data:image\/jpeg;base64,/);
  assert.equal(result.preview.width,390);
  assert.equal(result.preview.height,844);
  for (const [path,type,status] of [["/lazy.svg","Images",200],["/clip.wav","Media",200],["/site.webmanifest","Manifest",200],["/","Document",200],["/client.js","JavaScript",200],["/screen.css","CSS",200],["/data","Fetch/XHR",200],["/missing","Fetch/XHR",404]]) {
    assert.ok(result.network.some(r=>new URL(r.url).pathname===path && r.resourceType===type && r.status===status),path);
  }
  assert.ok(result.console.some(event=>event.message.includes("fixture error")));
});
