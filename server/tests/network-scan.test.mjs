import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {scanNetwork} from "../network-scan.mjs";
import {readReport} from "../../client/lib/inspect.mjs";
import {toNetworkRows} from "../../client/lib/network-evidence.mjs";
test("HTTP network resource scan measures real media, font, JS, CSS and error records without chromium",async t=>{
  const seen=[];
  const server=createServer((req,res)=>{
    seen.push([req.url,req.headers.range]);
    if(req.url==="/"){res.writeHead(302,{location:"/page"});return res.end();}
    if(req.url==="/page"){res.setHeader("content-type","text/html");return res.end('<link rel="stylesheet" href="/a.css"><script src="/app.js"></script><img src="/notfound.png"><video src="/hero.mp4"></video><link rel="manifest" href="/app.webmanifest"><script src="http://169.254.169.254/never.js"></script>');}
    if(req.url==="/a.css"){res.setHeader("content-type","text/css");return res.end('@font-face{src:url(/my.woff2)}');}
    if(req.url==="/hero.mp4"){res.writeHead(206,{"content-type":"video/mp4","content-range":"bytes 0-4/10000"});return res.end("12345");}
    if(req.url==="/notfound.png"){res.writeHead(404,{"content-type":"image/png"});return res.end("missing");}
    if(req.url==="/app.js"){res.writeHead(200,{"content-type":"application/javascript","set-cookie":"secret=123"});return res.end("ok");}
    res.writeHead(200,{"content-type":req.url.endsWith(".woff2")?"font/woff2":"application/manifest+json"});res.end("abc");
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");t.after(()=>{server.closeAllConnections();server.close();});
  const data=await scanNetwork("http://127.0.0.1:"+server.address().port);
  const by=name=>data.rows.find(r=>r.name===name);
  assert.equal(by("hero.mp4").status,206);assert.equal(by("hero.mp4").resourceType,"Media");assert.equal(by("hero.mp4").partial,true);assert.equal(by("hero.mp4").resourceSize,null);assert.equal(by("hero.mp4").sampledBytes,5);
  assert.equal(by("notfound.png").status,404);assert.equal(by("notfound.png").failed,true);assert.equal(by("my.woff2").resourceType,"Fonts");assert.equal(by("app.webmanifest").resourceType,"Manifest");assert.equal(by("app.js").responseHeaders["set-cookie"],"[redacted]");
  assert.equal(data.rows[0].status,302);assert.ok(data.rows.every(r=>r.durationMs>=0&&r.startOffsetMs>=0));assert.equal(data.skipped.length,1);assert.ok(seen.some(([p,range])=>p==="/hero.mp4"&&range==="bytes=0-65535"));assert.ok(!seen.some(([p])=>p.includes("never")));
});
test("HAR import keeps resource type, headers, timestamps and zero transfer but strips secrets",()=>{
  const input={log:{entries:[{startedDateTime:"2026-12-25T00:00:00Z",_resourceType:"media",_fromDiskCache:true,time:4,request:{url:"https://example.com/hero.mp4?token=secret",method:"GET",headers:[{name:"Authorization",value:"Bearer SECRET"}],queryString:[{name:"token",value:"SECRET"}]},response:{status:304,_transferSize:0,content:{mimeType:"video/mp4",size:0},headers:[{name:"Content-Type",value:"video/mp4"},{name:"Set-Cookie",value:"SECRET"}]},timings:{wait:2,receive:2}}]}};
  const row=toNetworkRows([],readReport(JSON.stringify(input)).network)[0];
  assert.equal(row.resourceType,"Media");assert.equal(row.status,304);assert.equal(row.fromCache,true);assert.equal(row.transferSize,0);assert.equal(row.requestHeaders.Authorization,"[redacted]");assert.equal(row.responseHeaders["Content-Type"],"video/mp4");assert.equal(row.responseHeaders["Set-Cookie"],"[redacted]");assert.equal(row.url,"https://example.com/hero.mp4");assert.equal(row.queryParams[0].value,"[redacted]");
});
