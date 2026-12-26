import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {runFullWebsiteAudit} from "../audit-engine.mjs";
import {fetchPublicDocument} from "../http-probe.mjs";
import {readReport, requestRow} from "../../client/lib/inspect.mjs";
import {toNetworkRows} from "../../client/lib/network-evidence.mjs";

test("HTTP-first audit follows validated redirects and works without launching Chromium", async t=>{
  let hits=[];
  const target=createServer((req,res)=>{
    hits.push(req.url);
    if(req.url==="/") {res.writeHead(302,{location:"/page"});return res.end();}
    if(req.url==="/robots.txt"){res.setHeader("content-type","text/plain");return res.end("User-agent: *\nAllow: /");}
    if(req.url==="/sitemap.xml"){res.setHeader("content-type","application/xml");return res.end("<urlset/>");}
    if(req.url==="/missing"){res.statusCode=404;return res.end("missing");}
    if(req.url==="/bad-redirect"){res.writeHead(302,{location:"http://169.254.169.254/"});return res.end();}
    res.setHeader("Content-Type","text/html");res.end('<html lang="en"><head><title>HTTP fixture</title><meta name="description" content="Static audit"><script src="/_next/app.js"></script></head><body><h1>Test</h1><img src="/missing"><a href="/missing">Broken</a></body></html>');
  });
  target.listen(0,"127.0.0.1");await once(target,"listening");
  t.after(()=>{target.closeAllConnections();target.close()});
  const url="http://127.0.0.1:"+target.address().port;
  const r=await runFullWebsiteAudit(url);
  assert.equal(r.status,"COMPLETED");assert.equal(r.mode,"http");assert.equal(r.page.status,200);
  assert.equal(r.page.redirects.length,1);assert.equal(r.page.html.missingAlt,1);assert.equal(r.seo.links.sampledBroken.length,1);
  assert.equal(r.lighthouse,null);assert.equal(r.deep,null);assert.equal(r.ssl.applicable,false);
  assert.equal(r.checks.find(c=>c.id==="browser").state,"optional");
  assert.equal(r.page.technologies.find(x=>x.name==="Next.js")?.name,"Next.js");
  await assert.rejects(fetchPublicDocument(url+"/bad-redirect",{allowLoopback:true}),/blocked/i);
});

test("manual and imported request timing keeps unmeasured phases unknown",()=>{
  const row=requestRow({url:"https://example.org/a",method:"GET",status:200,ms:null});
  assert.equal(row.ms,null);
  const manual=toNetworkRows([], [row])[0];assert.equal(manual.startOffsetMs,null);assert.equal(manual.durationMs,null);assert.equal(manual.transferSize,null);assert.equal(manual.timings.ttfbMs,undefined);
  const har=readReport(JSON.stringify({log:{entries:[{startedDateTime:"2025-01-01T00:00:00.000Z",request:{url:"https://example.org/a"},response:{status:200},time:15,timings:{wait:9,receive:6}},{startedDateTime:"2025-01-01T00:00:00.075Z",request:{url:"https://example.org/b"},response:{status:200},time:21}]}}));
  const rows=toNetworkRows([],har.network);assert.equal(rows[1].startOffsetMs,75);assert.equal(rows[0].timings.ttfbMs,9);assert.equal(rows[0].timings.dnsMs,null);
});
